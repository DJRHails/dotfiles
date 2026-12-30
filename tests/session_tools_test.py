#!/usr/bin/env python3
"""Behaviour suite for the tools that act on a picked session.

ssh::durable's ctrl-x deletes a session only after a `y`; pi::resume refuses an ambiguous id
prefix; fork-session.sh writes a layout that stays valid KDL whatever the values hold; pi's bash
timeout kills a backgrounded command and says so; the tab sync reads the cmux tree. Every
external command (ssh, mosh, fzf, zellij, pi, cmux) is a stub and HOME is a temp dir.

Run: python3 tests/session_tools_test.py
"""

from __future__ import annotations

import json
import os
import pty
import re
import select
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PICKER = REPO / "modules/zellij/mosh-zellij.zsh"
PI_ALIASES = REPO / "modules/pi/aliases.zsh"
FORK = REPO / "modules/agents/skills/cmux-fork-session/reference/fork-session.sh"
BACKGROUND_SHELLS = REPO / "modules/pi/extensions/background-shells.ts"
TAB_SYNC = REPO / "modules/claude/hooks/sync_cmux_tab.py"
NODE = shutil.which("node")

# Runs whatever the picker bound to ctrl-x against the first row, then leaves like Esc.
FZF_STUB = r"""#!/usr/bin/env python3
import re, subprocess, sys
bind = next(a for a in sys.argv if a.startswith("ctrl-x:"))
action = re.match(r"ctrl-x:execute(?:-silent)?\((?P<cmd>.*)\)\+reload", bind)
subprocess.run(["sh", "-c", action["cmd"].replace("{1}", "sess1")])
sys.exit(130)
"""
SSH_STUB = """#!/bin/sh
case "$*" in
  *delete-session*) echo "$*" >>"$HOME/deleted" ;;
  *--stream*) printf 'sess1\\tlabel\\n' ;;
esac
"""
PI_STUB = """#!/usr/bin/env python3
import json, os, sys
print(json.dumps([os.getcwd(), *sys.argv[1:]]))
"""

# The parts of pi and typebox that background-shells.ts imports.
PI_PACKAGE_STUB = """
export const getAgentDir = () => process.env.HOME;
export const getShellConfig = () => ({ shell: "/bin/sh", args: ["-c"] });
export const truncateTail = (content) => ({ content, truncated: false });
"""
TYPEBOX_STUB = "export const Type = new Proxy({}, { get: () => () => ({}) });\n"
# Starts a command with a 1s timeout, then polls bash_output until the shell has ended.
BACKGROUND_DRIVER = """
import extension from "./extension.ts";
const tools = {};
extension({ registerTool: (tool) => { tools[tool.name] = tool; }, on() {} });
const call = (name, params) =>
  tools[name].execute("call", params, undefined, undefined, { cwd: process.env.HOME });
const params = { command: "sleep 30", timeout: 1, ...JSON.parse(process.argv[2]) };
const { backgroundShellId: shell_id } = (await call("bash", params)).details;
let result;
do {
  await new Promise((resolve) => setTimeout(resolve, 50));
  result = await call("bash_output", { shell_id });
} while (result.details.status === "running");
console.log(result.content[0].text);
"""


class Sandbox(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.env = {
            "HOME": str(self.root),
            "TMPDIR": str(self.root),
            "PATH": f"{self.bin}:/usr/bin:/bin",
        }

    def stub(self, name: str, body: str = "#!/bin/sh\n") -> None:
        path = self.bin / name
        path.write_text(body)
        path.chmod(0o755)


class PickerDeleteTest(Sandbox):
    def press_ctrl_x(self, answer: bytes) -> bool:
        """Drive the picker on a real tty, answer its prompt, report whether it deleted."""
        self.stub("fzf", FZF_STUB)
        self.stub("ssh", SSH_STUB)
        self.stub("mosh")
        (self.root / "deleted").unlink(missing_ok=True)
        env = self.env | {
            "DOTFILES": str(REPO),
            "CMUX_WORKSPACE_ID": "w",
            "CMUX_SURFACE_ID": "s",
        }
        pid, fd = pty.fork()
        if pid == 0:
            os.execvpe("zsh", ["zsh", "-f", "-c", f"source {PICKER}; ssh::durable host"], env)
        output, answered, deadline = b"", False, time.monotonic() + 30
        while time.monotonic() < deadline:
            if not select.select([fd], [], [], 0.1)[0]:
                continue
            try:
                chunk = os.read(fd, 1024)
            except OSError:
                break
            if not chunk:
                break
            output += chunk
            if not answered and b"[y/N]" in output:
                os.write(fd, answer)
                answered = True
        os.close(fd)
        os.waitpid(pid, 0)
        deleted = (self.root / "deleted").exists()
        self.assertTrue(answered or deleted, f"picker never reached ctrl-x: {output!r}")
        return deleted

    def test_anything_but_yes_deletes_nothing(self) -> None:
        for answer in (b"\n", b"n\n", b"yep\n", b"\x04"):
            with self.subTest(answer=answer):
                self.assertFalse(self.press_ctrl_x(answer))

    def test_yes_deletes_the_selected_session(self) -> None:
        self.assertTrue(self.press_ctrl_x(b"y\n"))
        self.assertIn("delete-session --force sess1", (self.root / "deleted").read_text())


class PiResumeTest(Sandbox):
    def setUp(self) -> None:
        super().setUp()
        self.stub("pi", PI_STUB)
        sessions = self.root / ".pi/agent/sessions/--proj--"
        sessions.mkdir(parents=True)
        for uuid in ("aaaa1111-one", "aaaa2222-two"):
            record = json.dumps({"type": "session", "cwd": str(self.root)})
            (sessions / f"2026-01-01T00-00-00_{uuid}.jsonl").write_text(record + "\n")

    def resume(self, args: str) -> subprocess.CompletedProcess[str]:
        script = f"source {PI_ALIASES}; pi::resume {args}"
        return subprocess.run(
            ["zsh", "-f", "-c", script], env=self.env, capture_output=True, text=True, check=False
        )

    def test_unique_prefix_passes_the_full_id_and_extra_arguments(self) -> None:
        done = self.resume("aaaa1 --model 'a b'")
        self.assertEqual(
            json.loads(done.stdout),
            [str(self.root), "--session", "aaaa1111-one", "--model", "a b"],
        )

    def test_ambiguous_prefix_lists_the_matches_and_starts_nothing(self) -> None:
        done = self.resume("aaaa")
        self.assertEqual((done.returncode, done.stdout), (1, ""))
        self.assertIn("aaaa1111-one", done.stderr)
        self.assertIn("aaaa2222-two", done.stderr)

    def test_timestamp_is_not_an_id(self) -> None:
        done = self.resume("2026")
        self.assertEqual((done.returncode, done.stdout), (1, ""))


class ForkLayoutTest(Sandbox):
    def test_remote_layout_is_valid_kdl_and_round_trips_awkward_values(self) -> None:
        surface = "AD03747D-1111-2222-3333-444455554665"
        host = f"test{os.getpid()}"
        forksess = f"cmux-{host}-fork-tag"
        layout = Path(f"/tmp/cmux-fork-{forksess}.kdl")
        self.addCleanup(layout.unlink, missing_ok=True)
        project = self.root / 'my "odd" \\ [dir]'
        project.mkdir()
        log = self.root / "session.jsonl"
        records = [
            {"type": "session", "id": "sid", "cwd": str(project)},
            {"type": "model_change", "provider": "p", "modelId": "claude-opus-5[fast]"},
        ]
        log.write_text("".join(json.dumps(r) + "\n" for r in records))
        lib = self.root / "lib.sh"
        lib.write_text(
            "CMUX_APP_HOST=apphost\n"
            "cmux_is_local() { return 1; }\n"
            "cmux_tree() { echo tree; }\n"
            f"cmux_surface_for_zellij() {{ echo {surface}; }}\n"
            """run_cmux() { echo '{"surface_id":"new-surface"}'; }\n"""
        )
        self.stub("ssh")
        self.stub("sleep")
        self.stub("humane", "#!/bin/sh\necho tag\n")
        self.stub("zellij", f"#!/bin/sh\necho {forksess}\n")
        self.stub("pi", PI_STUB)
        env = self.env | {
            "CMUX_REMOTE_LIB": str(lib),
            "CMUX_DURABLE_HOST": host,
            "ZELLIJ_SESSION_NAME": "z",
            "FORK_AGENT": "pi",
            "PI_SESSION_FILE": str(log),
        }
        subprocess.run(["bash", str(FORK)], env=env, check=True, capture_output=True, timeout=30)

        # A KDL quoted string; of its escapes the script only needs \\ and \".
        args = re.search(r'args "-ic" "(?P<cmd>(?:\\[\\"]|[^"\\])*)"\n', layout.read_text())
        self.assertIsNotNone(args, layout.read_text())
        command = re.sub(r"\\(.)", r"\1", args["cmd"])
        done = subprocess.run(
            ["zsh", "-f", "-c", command], env=env, check=True, capture_output=True, text=True
        )
        self.assertEqual(
            json.loads(done.stdout),
            [str(project), "--fork", str(log), "--provider", "p", "--model", "claude-opus-5[fast]"],
        )


@unittest.skipUnless(NODE, "node is not installed")
class BackgroundTimeoutTest(Sandbox):
    def ended_output(self, params: dict[str, bool], **env: str) -> str:
        for name, body in (
            ("@earendil-works/pi-coding-agent", PI_PACKAGE_STUB),
            ("typebox", TYPEBOX_STUB),
        ):
            package = self.root / "node_modules" / name
            package.mkdir(parents=True)
            (package / "package.json").write_text('{"type": "module", "exports": "./index.js"}')
            (package / "index.js").write_text(body)
        shutil.copy(BACKGROUND_SHELLS, self.root / "extension.ts")
        driver = self.root / "driver.mjs"
        driver.write_text(BACKGROUND_DRIVER)
        done = subprocess.run(
            [str(NODE), "--experimental-strip-types", str(driver), json.dumps(params)],
            env=self.env | env,
            capture_output=True,
            text=True,
            check=True,
            timeout=15,
        )
        return done.stdout

    def test_timeout_kills_a_command_started_in_the_background(self) -> None:
        self.assertIn("killed by its timeout", self.ended_output({"run_in_background": True}))

    def test_timeout_kills_a_command_moved_to_the_background(self) -> None:
        output = self.ended_output({}, PI_BG_AFTER_SECONDS="0.1")
        self.assertIn("killed by its timeout", output)


class TabSyncTest(Sandbox):
    def test_hook_renames_the_tab_after_the_session(self) -> None:
        surface = "AD03747D-1111-2222-3333-444455554665"
        # Like the real CLI: options before the subcommand give no output and exit 0.
        self.stub(
            "cmux",
            f"""#!/bin/sh
case $1 in
  tree) echo 'surface surface:1 {surface} [terminal] "old"' ;;
  rpc) printf '%s' "$3" >"$HOME/renamed"; echo '{{"surface_id":"{surface}"}}' ;;
esac
""",
        )
        (self.root / "sessions").mkdir()
        record = {"sessionId": "sid", "name": "new-name"}
        (self.root / "sessions/1.json").write_text(json.dumps(record))
        payload = {
            "hook_event_name": "Stop",
            "session_id": "sid",
            "transcript_path": str(self.root / "projects/p/sid.jsonl"),
        }
        env = self.env | {"CMUX_APP_BIN": str(self.bin / "cmux"), "CMUX_SURFACE_ID": surface}
        subprocess.run(
            [sys.executable, str(TAB_SYNC)],
            input=json.dumps(payload),
            env=env,
            text=True,
            check=True,
            timeout=30,
        )
        self.assertEqual(
            json.loads((self.root / "renamed").read_text()),
            {"action": "rename", "tab_id": surface, "title": "new-name"},
        )


if __name__ == "__main__":
    unittest.main()
