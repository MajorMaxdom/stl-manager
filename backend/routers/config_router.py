from pathlib import Path
from typing import List
from fastapi import APIRouter
from pydantic import BaseModel

from ..config import settings

router = APIRouter(prefix="/api/config", tags=["config"])


class SharePathInfo(BaseModel):
    path: str
    exists: bool


@router.get("/share-paths", response_model=List[SharePathInfo])
async def get_share_paths():
    return [
        SharePathInfo(path=str(p), exists=p.exists())
        for p in settings.share_paths_list
    ]


@router.post("/share-paths")
async def validate_share_path(body: dict):
    path_str = body.get("path")
    if not path_str:
        return {"valid": False, "error": "path required"}
    p = Path(path_str)
    return {
        "path": path_str,
        "exists": p.exists(),
        "is_dir": p.is_dir() if p.exists() else False,
        "note": "Paths must be configured via SHARE_PATHS environment variable and require container restart.",
    }
