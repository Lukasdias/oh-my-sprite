"""Launch with python -m apps.mcp_server from the repository root."""
import os
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import FastMCP, Image

from packages import studio

server = FastMCP("oh-my-sprite")


@server.tool()
def process_sprite(filename: str, width: int = 64, height: int = 96,
                   colors: int = 32, alpha_cutoff: int = 128,
                   crop: list[int] | None = None) -> dict[str, Any]:
    """Convert a PNG/JPEG basename in data/imports. Place a host-generated redraw there first."""
    folder = studio.DATA / "imports"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / filename
    if (not filename or any(c in filename for c in "/\\\\:") or filename in (".", "..")
            or (os.path.isreserved(filename) if hasattr(os.path, "isreserved") else Path(filename).is_reserved()) or path.suffix.lower() not in (".png", ".jpg", ".jpeg")
            or folder.resolve() != folder or path.resolve().parent != folder or not path.is_file()):
        raise ValueError("Expected a PNG or JPEG filename directly inside imports")
    with path.open("rb") as stream:
        return studio.render(stream.read(studio.LIMIT + 1), name=filename, width=width,
                             height=height, colors=colors, alpha_cutoff=alpha_cutoff, crop=crop)


@server.tool()
def list_versions() -> list[dict]:
    """List the last 50 local studio versions, newest first."""
    return studio.history()


@server.tool()
def preview_sprite(version_id: str) -> Image:
    """Return the saved PNG as an MCP image."""
    return Image(data=studio.read(version_id), format="png")


@server.tool()
def export_sprite(version_id: str) -> str:
    """Save a new PNG under the local exports directory without overwriting."""
    from uuid import uuid4
    png = studio.read(version_id)
    folder = studio.DATA / "exports"
    folder.mkdir(parents=True, exist_ok=True)
    if folder.resolve() != folder:
        raise ValueError("Invalid export directory")
    path = folder / f"sprite-{uuid4().hex}.png"
    with path.open("xb") as output:
        output.write(png)
    return str(path)


if __name__ == "__main__":
    server.run(transport="stdio")
