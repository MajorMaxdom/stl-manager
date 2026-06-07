import asyncio
import io
import re
import shutil
import uuid
from pathlib import Path
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import STLFile, STLMetadata
from ..config import settings
from ..services.dedup import compute_sha256
from ..services.stl_analyzer import analyze
from ..services.share_browser import browse, is_allowed

_KNOWN_CATEGORIES = {
    "mechanik": "Mechanik", "mechanic": "Mechanik",
    "deko": "Deko", "decor": "Deko", "decoration": "Deko",
    "werkzeug": "Werkzeug", "tool": "Werkzeug", "tools": "Werkzeug",
    "elektronik": "Elektronik", "electronic": "Elektronik",
    "haushalt": "Haushalt", "household": "Haushalt", "home": "Haushalt",
    "spielzeug": "Spielzeug", "toy": "Spielzeug", "toys": "Spielzeug",
}

router = APIRouter(prefix="/api/import", tags=["import"])


async def _import_file(source_path: str, db: AsyncSession) -> dict:
    src = Path(source_path)
    if not is_allowed(src):
        return {"path": source_path, "error": "access_denied"}
    if not src.exists():
        return {"path": source_path, "error": "not_found"}

    content = src.read_bytes()
    file_obj = io.BytesIO(content)
    sha256 = compute_sha256(file_obj)

    existing = await db.execute(select(STLFile).where(STLFile.sha256_hash == sha256))
    if existing.scalar_one_or_none():
        return {"path": source_path, "skipped": "duplicate"}

    stl_dir = Path(settings.stl_data_dir)
    stl_dir.mkdir(parents=True, exist_ok=True)
    stl_id = uuid.uuid4().hex
    dest = stl_dir / f"{stl_id}_{src.name}"
    shutil.copy2(str(src), str(dest))

    loop = asyncio.get_event_loop()
    analysis = await loop.run_in_executor(None, analyze, str(dest))

    stl = STLFile(
        id=stl_id,
        filename=src.name,
        filepath=str(dest),
        file_size_bytes=len(content),
        sha256_hash=sha256,
        source="import",
        import_source_path=source_path,
        uploaded_at=datetime.utcnow(),
        **analysis,
    )
    db.add(stl)
    await db.commit()
    return {"path": source_path, "id": stl_id, "success": True}


@router.get("/suggest")
async def suggest_metadata(filename: str = Query(""), folder: str = Query("")):
    name = Path(filename).stem
    name = name.replace("_", " ").replace("-", " ")
    name = re.sub(r'([a-z])([A-Z])', r'\1 \2', name)
    display_name = name.strip()

    category = None
    if folder:
        folder_lower = folder.lower()
        for key, cat in _KNOWN_CATEGORIES.items():
            if key in folder_lower:
                category = cat
                break

    tags = []
    if folder:
        for part in Path(folder).parts:
            clean = part.strip("/. ")
            if len(clean) > 2:
                tags.append(clean)
    tags = list(dict.fromkeys(tags))[:5]

    return {"display_name": display_name, "category": category, "tags": tags}


@router.get("/browse")
async def browse_shares(path: str = Query(None)):
    try:
        return browse(path)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except NotADirectoryError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/file")
async def import_file(body: dict, db: AsyncSession = Depends(get_db)):
    import json as json_module
    source_path = body.get("source_path")
    if not source_path:
        raise HTTPException(status_code=400, detail="source_path required")
    result = await _import_file(source_path, db)
    if result.get("error") == "access_denied":
        raise HTTPException(status_code=403, detail="Access denied")
    if result.get("error") == "not_found":
        raise HTTPException(status_code=404, detail="File not found")

    suggested = body.get("suggested_metadata")
    if suggested and result.get("success") and result.get("id"):
        stl_id = result["id"]
        meta = STLMetadata(
            stl_id=stl_id,
            display_name=suggested.get("display_name") or None,
            category=suggested.get("category") or None,
            tags=json_module.dumps(suggested.get("tags") or []),
        )
        db.add(meta)
        await db.commit()

    return result


@router.post("/folder")
async def import_folder(body: dict, db: AsyncSession = Depends(get_db)):
    source_path = body.get("source_path")
    recursive = body.get("recursive", False)
    if not source_path:
        raise HTTPException(status_code=400, detail="source_path required")

    folder = Path(source_path)
    if not is_allowed(folder):
        raise HTTPException(status_code=403, detail="Access denied")
    if not folder.exists() or not folder.is_dir():
        raise HTTPException(status_code=404, detail="Directory not found")

    pattern = "**/*.stl" if recursive else "*.stl"
    stl_files = list(folder.glob(pattern))

    imported = 0
    skipped_duplicates = 0
    errors = []

    for stl_path in stl_files:
        result = await _import_file(str(stl_path), db)
        if result.get("success"):
            imported += 1
        elif result.get("skipped") == "duplicate":
            skipped_duplicates += 1
        else:
            errors.append({"path": str(stl_path), "error": result.get("error", "unknown")})

    return {
        "imported": imported,
        "skipped_duplicates": skipped_duplicates,
        "errors": errors,
    }
