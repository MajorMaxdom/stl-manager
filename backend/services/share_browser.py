from pathlib import Path
from datetime import datetime
from typing import Optional
from ..config import settings


def _allowed_roots() -> list[Path]:
    return [r.resolve() for r in settings.share_paths_list]


def is_allowed(path: Path) -> bool:
    resolved = path.resolve()
    roots = _allowed_roots()
    return any(
        resolved == root or root in resolved.parents
        for root in roots
    )


def browse(path_str: Optional[str] = None) -> dict:
    if path_str is None:
        roots = settings.share_paths_list
        return {
            "path": None,
            "subdirs": [
                {"name": str(r), "path": str(r)}
                for r in roots
            ],
            "stl_files": [],
        }

    target = Path(path_str)

    if not is_allowed(target):
        raise PermissionError(f"Access denied: {path_str}")

    if not target.exists():
        raise FileNotFoundError(f"Path not found: {path_str}")

    if not target.is_dir():
        raise NotADirectoryError(f"Not a directory: {path_str}")

    subdirs = []
    stl_files = []

    for entry in sorted(target.iterdir()):
        try:
            stat = entry.stat()
        except (PermissionError, OSError):
            continue

        if entry.is_dir():
            subdirs.append({
                "name": entry.name,
                "path": str(entry),
            })
        elif entry.is_file() and entry.suffix.lower() == ".stl":
            stl_files.append({
                "name": entry.name,
                "path": str(entry),
                "size_bytes": stat.st_size,
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            })

    return {
        "path": str(target),
        "subdirs": subdirs,
        "stl_files": stl_files,
    }
