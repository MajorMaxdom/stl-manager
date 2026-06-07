from pathlib import Path
from typing import Optional
from ..config import settings


def save_thumbnail(stl_id: str, image_data: bytes) -> str:
    if not image_data:
        raise ValueError("Empty image data")
    if not image_data.startswith(b"\x89PNG"):
        raise ValueError("Not a valid PNG file")

    thumb_dir = Path(settings.thumbnail_dir)
    thumb_dir.mkdir(parents=True, exist_ok=True)
    path = thumb_dir / f"{stl_id}.png"
    path.write_bytes(image_data)
    return str(path)


def get_thumbnail_path(stl_id: str) -> Optional[str]:
    path = Path(settings.thumbnail_dir) / f"{stl_id}.png"
    return str(path) if path.exists() else None


def delete_thumbnail(stl_id: str) -> None:
    path = Path(settings.thumbnail_dir) / f"{stl_id}.png"
    if path.exists():
        path.unlink()
