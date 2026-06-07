import json
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, ConfigDict, field_validator


# ── Metadata ──────────────────────────────────────────────────────────────────

class MetadataBase(BaseModel):
    display_name: Optional[str] = None
    description: Optional[str] = None
    tags: Optional[List[str]] = None
    category: Optional[str] = None
    material: Optional[str] = None
    color: Optional[str] = None
    layer_height_mm: Optional[float] = None
    infill_percent: Optional[int] = None
    supports_needed: Optional[bool] = None
    estimated_print_time_min: Optional[int] = None
    estimated_weight_g: Optional[float] = None
    estimated_filament_m: Optional[float] = None
    notes: Optional[str] = None


class MetadataCreate(MetadataBase):
    pass


class MetadataPatch(MetadataBase):
    pass


class MetadataResponse(MetadataBase):
    model_config = ConfigDict(from_attributes=True)

    id: str
    stl_id: str
    updated_at: datetime

    @field_validator("tags", mode="before")
    @classmethod
    def parse_tags(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return []
        return v or []


# ── STL File ──────────────────────────────────────────────────────────────────

class STLFileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    filepath: str
    file_size_bytes: int
    sha256_hash: str
    thumbnail_path: Optional[str] = None
    uploaded_at: datetime
    source: str
    import_source_path: Optional[str] = None
    triangle_count: Optional[int] = None
    volume_cm3: Optional[float] = None
    bbox_x_mm: Optional[float] = None
    bbox_y_mm: Optional[float] = None
    bbox_z_mm: Optional[float] = None
    is_favorite: bool = False
    metadata_: Optional[MetadataResponse] = None

    @field_validator("metadata_", mode="before")
    @classmethod
    def pass_metadata(cls, v):
        return v


class STLFileListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    file_size_bytes: int
    uploaded_at: datetime
    source: str
    triangle_count: Optional[int] = None
    volume_cm3: Optional[float] = None
    bbox_x_mm: Optional[float] = None
    bbox_y_mm: Optional[float] = None
    bbox_z_mm: Optional[float] = None
    thumbnail_path: Optional[str] = None
    is_favorite: bool = False
    metadata_: Optional[MetadataResponse] = None


class STLFileListResponse(BaseModel):
    items: List[STLFileListItem]
    total: int
    page: int
    per_page: int


class DuplicateResponse(BaseModel):
    existing_id: str
    existing_name: str


# ── Stats ─────────────────────────────────────────────────────────────────────

class RecentUpload(BaseModel):
    id: str
    filename: str
    thumbnail_path: Optional[str] = None
    uploaded_at: datetime


class StatsResponse(BaseModel):
    total_stl_files: int
    total_size_bytes: int
    top_tags: List[str]
    by_material: Dict[str, int] = {}
    by_category: Dict[str, int] = {}
    files_without_thumbnail: int = 0
    recent_uploads: List[RecentUpload] = []
