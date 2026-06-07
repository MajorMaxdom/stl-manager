import uuid
from datetime import datetime
from sqlalchemy import String, Integer, Float, Boolean, Text, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base


def new_uuid() -> str:
    return str(uuid.uuid4())


class STLFile(Base):
    __tablename__ = "stl_files"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    filepath: Mapped[str] = mapped_column(Text, nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    thumbnail_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    source: Mapped[str] = mapped_column(Text, default="upload")
    import_source_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    triangle_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    volume_cm3: Mapped[float | None] = mapped_column(Float, nullable=True)
    bbox_x_mm: Mapped[float | None] = mapped_column(Float, nullable=True)
    bbox_y_mm: Mapped[float | None] = mapped_column(Float, nullable=True)
    bbox_z_mm: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")

    metadata_: Mapped["STLMetadata | None"] = relationship(
        "STLMetadata",
        back_populates="stl_file",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class STLMetadata(Base):
    __tablename__ = "stl_metadata"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    stl_id: Mapped[str] = mapped_column(String(36), ForeignKey("stl_files.id"), nullable=False)
    display_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    tags: Mapped[str | None] = mapped_column(Text, default="[]")
    category: Mapped[str | None] = mapped_column(Text, nullable=True)
    material: Mapped[str | None] = mapped_column(Text, nullable=True)
    color: Mapped[str | None] = mapped_column(Text, nullable=True)
    layer_height_mm: Mapped[float | None] = mapped_column(Float, nullable=True)
    infill_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    supports_needed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    estimated_print_time_min: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_weight_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    estimated_filament_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    stl_file: Mapped["STLFile"] = relationship("STLFile", back_populates="metadata_")


class Collection(Base):
    __tablename__ = "collections"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[str] = mapped_column(Text, default="manual", server_default="manual")
    filter_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    items: Mapped[list["CollectionItem"]] = relationship(
        "CollectionItem", cascade="all, delete-orphan"
    )


class CollectionItem(Base):
    __tablename__ = "collection_items"
    __table_args__ = (UniqueConstraint("collection_id", "stl_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    collection_id: Mapped[str] = mapped_column(String(36), ForeignKey("collections.id"), nullable=False)
    stl_id: Mapped[str] = mapped_column(String(36), ForeignKey("stl_files.id"), nullable=False)
