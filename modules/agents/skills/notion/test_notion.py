"""Offline tests for the Markdown rendering in notion.py.

Run: uv run --no-project --with pytest,browser-cookie3,diskcache,emboss,pydantic,requests,\
rich,typer pytest test_notion.py -q
"""

import notion


def _render_children(*children: tuple[str, str]) -> list[str]:
    """Render a page holding `(type, text)` blocks and return its non-blank lines."""
    blocks = {
        f"b{i}": notion.NotionBlock(type=kind, properties={"title": [[text]]})
        for i, (kind, text) in enumerate(children)
    }
    page = notion.NotionBlock(type="page", content=list(blocks))
    return [line for line in notion._render({"page": page, **blocks}, "page").splitlines() if line]


def test_a_numbered_list_restarts_after_another_block():
    rendered = _render_children(
        ("numbered_list", "one"),
        ("numbered_list", "two"),
        ("text", "between"),
        ("numbered_list", "again"),
    )
    assert rendered == ["1. one", "2. two", "between", "1. again"]
