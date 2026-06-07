import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import STLFile, STLMetadata
from ..schemas import MetadataCreate, MetadataPatch, MetadataResponse

router = APIRouter(prefix="/api/stl", tags=["metadata"])


def _tags_to_json(tags) -> str:
    if tags is None:
        return "[]"
    return json.dumps(tags)


@router.get("/{stl_id}/metadata", response_model=MetadataResponse)
async def get_metadata(stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLMetadata).where(STLMetadata.stl_id == stl_id))
    meta = result.scalar_one_or_none()
    if not meta:
        raise HTTPException(status_code=404, detail="Metadata not found")
    return meta


@router.put("/{stl_id}/metadata", response_model=MetadataResponse)
async def put_metadata(stl_id: str, body: MetadataCreate, db: AsyncSession = Depends(get_db)):
    stl_result = await db.execute(select(STLFile).where(STLFile.id == stl_id))
    if not stl_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="STL file not found")

    result = await db.execute(select(STLMetadata).where(STLMetadata.stl_id == stl_id))
    meta = result.scalar_one_or_none()

    data = body.model_dump()
    data["tags"] = _tags_to_json(data.get("tags"))
    data["updated_at"] = datetime.utcnow()

    if meta:
        for k, v in data.items():
            setattr(meta, k, v)
    else:
        meta = STLMetadata(stl_id=stl_id, **data)
        db.add(meta)

    await db.commit()
    await db.refresh(meta)
    return meta


@router.patch("/{stl_id}/metadata", response_model=MetadataResponse)
async def patch_metadata(stl_id: str, body: MetadataPatch, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(STLMetadata).where(STLMetadata.stl_id == stl_id))
    meta = result.scalar_one_or_none()
    if not meta:
        raise HTTPException(status_code=404, detail="Metadata not found")

    updates = body.model_dump(exclude_unset=True)
    if "tags" in updates:
        updates["tags"] = _tags_to_json(updates["tags"])
    updates["updated_at"] = datetime.utcnow()

    for k, v in updates.items():
        setattr(meta, k, v)

    await db.commit()
    await db.refresh(meta)
    return meta
