#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["httpx[http2]==0.29.0", "typer==0.29.5"]
# ///
"""Commands for SITE_DOMAIN. Run `--help` for the list; model.md explains the site."""

import httpx
import typer

BASE = "https://SITE_DOMAIN"
app = typer.Typer(add_completion=False, no_args_is_help=True, help=__doc__)


@app.callback()
def main() -> None:
    """Keep subcommand names even while there is only one."""


def get(path: str, **params: str | int) -> httpx.Response:
    """GET a path, and stop with a clear message on anything but success."""
    with httpx.Client(base_url=BASE, http2=True, follow_redirects=True, timeout=30) as client:
        response = client.get(path, params=params or None)
    if response.is_error:
        typer.echo(f"HTTP {response.status_code} from {response.url}", err=True)
        raise typer.Exit(1)
    return response


@app.command()
def read(path: str) -> None:
    """Print a page's raw text. Replace this with commands that return only what is needed."""
    typer.echo(get(path).text)


# A command that changes something on the site takes `yes: bool = False`. Without --yes it prints
# what it would send and stops. site_model.py recognises such commands by that option.


if __name__ == "__main__":
    app()
