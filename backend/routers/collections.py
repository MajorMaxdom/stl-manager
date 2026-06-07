import json as json_module
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import Collection, CollectionItem, STLFile, STLMetadata

router = APIRouter(prefix="/api/collections", tags=["collections"])


class CollectionCreate(BaseModel):
    name: str
    type: str = "manual"
    filter_json: Optional[str] = None


class CollectionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    type: str = "manual"
    filter_json: Optional[str] = None
    created_at: datetime
    item_count: int = 0


async def _smart_count(col: Collection, db: AsyncSession) -> int:
    if not col.filter_json:
        return 0
    try:
        f = json_module.loads(col.filter_json)
    except Exception:
        return 0
    q = select(func.count(STLFile.id)).outerjoin(STLFile.metadata_)
    if f.get("material"):
        q = q.where(STLMetadata.material == f["material"])
    if f.get("category"):
        q = q.where(STLMetadata.category == f["category"])
    for t in f.get("tags", []):
        q = q.where(STLMetadata.tags.like(f'%"{t}"%'))
    if f.get("favorites_only"):
        q = q.where(STLFile.is_favorite == True)
    return (await db.execute(q)).scalar() or 0


@router.get("", response_model=List[CollectionResponse])
async def list_collections(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Collection).order_by(Collection.name))
    collections = result.scalars().all()
    out = []
    for col in collections:
        if col.type == "smart":
            count = await _smart_count(col, db)
        else:
            count_result = await db.execute(
                select(func.count(CollectionItem.id)).where(CollectionItem.collection_id == col.id)
            )
            count = count_result.scalar() or 0
        out.append(CollectionResponse(
            id=col.id, name=col.name, type=col.type, filter_json=col.filter_json,
            created_at=col.created_at, item_count=count,
        ))
    return out


@router.post("", response_model=CollectionResponse, status_code=201)
async def create_collection(body: CollectionCreate, db: AsyncSession = Depends(get_db)):
    col = Collection(name=body.name.strip(), type=body.type, filter_json=body.filter_json)
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return CollectionResponse(
        id=col.id, name=col.name, type=col.type, filter_json=col.filter_json,
        created_at=col.created_at, item_count=0,
    )


@router.get("/{collection_id}/items")
async def get_collection_items(collection_id: str, db: AsyncSession = Depends(get_db)):
    from ..schemas import STLFileListItem
    result = await db.execute(select(Collection).where(Collection.id == collection_id))
    col = result.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")

    if col.type == "smart" and col.filter_json:
        try:
            f = json_module.loads(col.filter_json)
        except Exception:
            return []
        q = select(STLFile).outerjoin(STLFile.metadata_)
        if f.get("material"):
            q = q.where(STLMetadata.material == f["material"])
        if f.get("category"):
            q = q.where(STLMetadata.category == f["category"])
        for t in f.get("tags", []):
            q = q.where(STLMetadata.tags.like(f'%"{t}"%'))
        if f.get("favorites_only"):
            q = q.where(STLFile.is_favorite == True)
        items_result = await db.execute(q)
        items = items_result.scalars().unique().all()
        return [STLFileListItem.model_validate(i) for i in items]
    else:
        items_result = await db.execute(
            select(STLFile).join(CollectionItem, CollectionItem.stl_id == STLFile.id)
            .where(CollectionItem.collection_id == collection_id)
        )
        items = items_result.scalars().unique().all()
        return [STLFileListItem.model_validate(i) for i in items]


@router.delete("/{collection_id}", status_code=204)
async def delete_collection(collection_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Collection).where(Collection.id == collection_id))
    col = result.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    await db.delete(col)
    await db.commit()


@router.patch("/{collection_id}", response_model=CollectionResponse)
async def rename_collection(collection_id: str, body: CollectionCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Collection).where(Collection.id == collection_id))
    col = result.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    col.name = body.name.strip()
    await db.commit()
    count_result = await db.execute(
        select(func.count(CollectionItem.id)).where(CollectionItem.collection_id == col.id)
    )
    count = count_result.scalar() or 0
    return CollectionResponse(
        id=col.id, name=col.name, type=col.type, filter_json=col.filter_json,
        created_at=col.created_at, item_count=count,
    )


@router.post("/{collection_id}/items", status_code=204)
async def add_to_collection(collection_id: str, body: dict, db: AsyncSession = Depends(get_db)):
    stl_id = body.get("stl_id")
    if not stl_id:
        raise HTTPException(status_code=400, detail="stl_id required")
    existing = await db.execute(
        select(CollectionItem).where(
            CollectionItem.collection_id == collection_id,
            CollectionItem.stl_id == stl_id,
        )
    )
    if existing.scalar_one_or_none():
        return  # already in collection, idempotent
    item = CollectionItem(collection_id=collection_id, stl_id=stl_id)
    db.add(item)
    await db.commit()


@router.delete("/{collection_id}/items/{stl_id}", status_code=204)
async def remove_from_collection(collection_id: str, stl_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(CollectionItem).where(
            CollectionItem.collection_id == collection_id,
            CollectionItem.stl_id == stl_id,
        )
    )
    item = result.scalar_one_or_none()
    if item:
        await db.delete(item)
        await db.commit()


@router.get("/{collection_id}/stl-ids")
async def get_collection_stl_ids(collection_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(CollectionItem.stl_id).where(CollectionItem.collection_id == collection_id)
    )
    return [row[0] for row in result.all()]
