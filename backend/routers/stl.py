import asyncio
import io
import json as json_module
import os
import uuid
import zipfile
from pathlib import Path
from typing import Optional, List
from datetime import datetime

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import STLFile, STLMetadata, CollectionItem
from ..schemas import STLFileResponse, STLFileListResponse, STLFileListItem
from ..config import settings
from ..services.dedup import compute_sha256
from ..services.stl_analyzer import analyze
from ..services import thumbnail as thumb_service

router = APIRouter(prefix="/api/stl", tags=["stl"])

PLACEHOLDER_SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150" viewBox="0 0 200 150">
  <rect width="200" height="150" fill="#1e2128"/>
  <text x="100" y="75" text-anchor="middle" dominant-baseline="middle" font-family="monospace" font-size="12" fill="#52576a">No thumbnail</text>
</svg>"""


@router.get("", response_model=STLFileListResponse)
async def list_stl_files(
    page: int = Query(1, ge=1),
    per_page: int = Query(24, ge=1, le=100),
    search: Optional[str] = Query(None),
    tag: List[str] = Query(default=[]),
    material: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    sort_by: str = Query("uploaded_at"),
    sort_dir: str = Query("desc"),
    collection_id: Optional[str] = Query(None),
    favorites_only: bool = Query(False),
    db: AsyncSession = Depends(get_db),
):
    query = select(STLFile).outerjoin(STLFile.metadata_)

    if collection_id:
        query = query.join(CollectionItem, CollectionItem.stl_id == STLFile.id).where(
            CollectionItem.collection_id == collection_id
        )

    if search:
        term = f"%{search}%"
        query = query.where(
            or_(
                STLFile.filename.ilike(term),
                STLMetadata.display_name.ilike(term),
            )
        )
    for t in tag:
        query = query.where(STLMetadata.tags.like(f'%"{t}"%'))
    if material:
        query = query.where(STLMetadata.material == material)
    if category:
        query = query.where(STLMetadata.category == category)
    if favorites_only:
        query = query.where(STLFile.is_favorite == True)

    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar() or 0

    sort_column = getattr(STLFile, sort_by, STLFile.uploaded_at)
    if sort_dir == "desc":
        query = query.order_by(sort_column.desc())
    else:
        query = query.order_by(sort_column.asc())

    query = query.offset((page - 1) * per_page).limit(per_page)
    result = await db.execute(query)
    items = result.scalars().unique().all()

    return STLFileListResponse(
        items=[STLFileListItem.model_validate(item) for item in items],
        total=total,
        page=page,
        per_page=per_page,
    )


@router.get("/{stl_id}", response_model=STLFileResponse)
async def get_stl_file(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")
    return stl


@router.post("/upload", status_code=201)
async def upload_stl_files(
    files: list[UploadFile] = File(...),
    db: AsyncSession = Depends(get_db),
):
    results = []
    stl_dir = Path(settings.stl_data_dir)
    stl_dir.mkdir(parents=True, exist_ok=True)
    max_bytes = settings.max_upload_size_mb * 1024 * 1024

    for upload in files:
        content = await upload.read()
        if len(content) > max_bytes:
            results.append({"filename": upload.filename, "error": "File too large"})
            continue

        file_obj = io.BytesIO(content)
        sha256 = compute_sha256(file_obj)

        existing = await db.execute(select(STLFile).where(STLFile.sha256_hash == sha256))
        dup = existing.scalar_one_or_none()
        if dup:
            results.append({
                "filename": upload.filename,
                "duplicate": True,
                "existing_id": dup.id,
                "existing_name": dup.filename,
            })
            continue

        stl_id = uuid.uuid4().hex
        safe_name = Path(upload.filename).name
        dest = stl_dir / f"{stl_id}_{safe_name}"

        async with aiofiles.open(dest, "wb") as f:
            await f.write(content)

        loop = asyncio.get_event_loop()
        analysis = await loop.run_in_executor(None, analyze, str(dest))

        stl = STLFile(
            id=stl_id,
            filename=safe_name,
            filepath=str(dest),
            file_size_bytes=len(content),
            sha256_hash=sha256,
            source="upload",
            uploaded_at=datetime.utcnow(),
            **analysis,
        )
        db.add(stl)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            # Race condition: another concurrent upload committed the same hash first
            try:
                os.unlink(dest)
            except Exception:
                pass
            existing2 = await db.execute(select(STLFile).where(STLFile.sha256_hash == sha256))
            dup2 = existing2.scalar_one_or_none()
            results.append({
                "filename": upload.filename,
                "duplicate": True,
                "existing_id": dup2.id if dup2 else None,
                "existing_name": dup2.filename if dup2 else upload.filename,
            })
            continue
        await db.refresh(stl)
        results.append({"id": stl.id, "filename": stl.filename, "success": True})

    return {"results": results}


@router.get("/{stl_id}/download")
async def download_stl(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")
    if not os.path.exists(stl.filepath):
        raise HTTPException(status_code=404, detail="File not found on disk")
    return FileResponse(
        stl.filepath,
        filename=stl.filename,
        media_type="application/octet-stream",
    )


@router.get("/{stl_id}/thumbnail")
async def get_thumbnail(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")

    thumb_path = thumb_service.get_thumbnail_path(stl_id)
    if thumb_path:
        return FileResponse(thumb_path, media_type="image/png")

    return Response(content=PLACEHOLDER_SVG, media_type="image/svg+xml")


@router.post("/{stl_id}/thumbnail", status_code=204)
async def upload_thumbnail(
    stl_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")

    data = await file.read()
    try:
        path = thumb_service.save_thumbnail(stl_id, data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    stl.thumbnail_path = path
    await db.commit()


@router.delete("/{stl_id}", status_code=204)
async def delete_stl(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")

    filepath = stl.filepath
    await db.delete(stl)
    await db.commit()

    try:
        if os.path.exists(filepath):
            os.unlink(filepath)
        thumb_service.delete_thumbnail(stl_id)
    except Exception:
        pass


@router.patch("/{stl_id}/favorite")
async def set_favorite(stl_id: str, body: dict, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")
    stl.is_favorite = bool(body.get("is_favorite", False))
    await db.commit()
    return {"is_favorite": stl.is_favorite}


@router.post("/export")
async def export_zip(body: dict, db: AsyncSession = Depends(get_db)):
    ids = body.get("ids", [])
    include_metadata = body.get("include_metadata", True)
    if not ids:
        raise HTTPException(status_code=400, detail="ids required")
    if len(ids) > 100:
        raise HTTPException(status_code=400, detail="Max. 100 IDs pro Export")

    result = await db.execute(select(STLFile).where(STLFile.id.in_(ids)))
    stl_files = result.scalars().unique().all()

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        metadata_list = []
        for stl in stl_files:
            if os.path.exists(stl.filepath):
                zf.write(stl.filepath, stl.filename)
                if include_metadata:
                    m = stl.metadata_
                    metadata_list.append({
                        "filename": stl.filename,
                        "display_name": m.display_name if m else None,
                        "tags": json_module.loads(m.tags or "[]") if m else [],
                        "category": m.category if m else None,
                        "material": m.material if m else None,
                        "notes": m.notes if m else None,
                    })
        if include_metadata:
            zf.writestr("metadata.json", json_module.dumps(metadata_list, ensure_ascii=False, indent=2))

    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=stl-export.zip"},
    )


@router.get("/{stl_id}/similar")
async def get_similar(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    stl = result.scalar_one_or_none()
    if not stl:
        raise HTTPException(status_code=404, detail="STL file not found")

    if not stl.volume_cm3 or not stl.triangle_count:
        return []

    vol_min = stl.volume_cm3 * 0.90
    vol_max = stl.volume_cm3 * 1.10
    tri_min = int(stl.triangle_count * 0.95)
    tri_max = int(stl.triangle_count * 1.05)

    sim_q = select(STLFile).where(
        STLFile.id != stl_id,
        STLFile.sha256_hash != stl.sha256_hash,
        STLFile.volume_cm3.between(vol_min, vol_max),
        STLFile.triangle_count.between(tri_min, tri_max),
    ).limit(10)
    sim_result = await db.execute(sim_q)
    items = list(sim_result.scalars().unique().all())
    items.sort(key=lambda x: abs((x.volume_cm3 or 0) - stl.volume_cm3))
    return [STLFileListItem.model_validate(item) for item in items]
