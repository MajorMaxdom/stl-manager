import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, func

from .database import init_db, AsyncSessionLocal
from .models import STLFile, STLMetadata
from .routers import stl, metadata, import_, config_router, collections


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="STL Manager", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(stl.router)
app.include_router(metadata.router)
app.include_router(import_.router)
app.include_router(config_router.router)
app.include_router(collections.router)


@app.get("/api/stats")
async def get_stats():
    async with AsyncSessionLocal() as db:
        total_files = (await db.execute(select(func.count(STLFile.id)))).scalar() or 0
        total_size = (await db.execute(select(func.sum(STLFile.file_size_bytes)))).scalar() or 0
        files_without_thumb = (
            await db.execute(select(func.count(STLFile.id)).where(STLFile.thumbnail_path.is_(None)))
        ).scalar() or 0

        # Tags
        tags_result = await db.execute(
            select(STLMetadata.tags).where(STLMetadata.tags.isnot(None))
        )
        tag_counts: dict[str, int] = {}
        for (tags_str,) in tags_result:
            try:
                tags = json.loads(tags_str)
                for t in tags:
                    tag_counts[t] = tag_counts.get(t, 0) + 1
            except Exception:
                pass
        top_tags = sorted(tag_counts, key=tag_counts.get, reverse=True)[:10]

        # Material breakdown
        mat_result = await db.execute(
            select(STLMetadata.material, func.count(STLMetadata.id))
            .where(STLMetadata.material.isnot(None))
            .group_by(STLMetadata.material)
        )
        by_material = {row[0]: row[1] for row in mat_result}

        # Category breakdown
        cat_result = await db.execute(
            select(STLMetadata.category, func.count(STLMetadata.id))
            .where(STLMetadata.category.isnot(None))
            .group_by(STLMetadata.category)
        )
        by_category = {row[0]: row[1] for row in cat_result}

        # Recent uploads
        recent_result = await db.execute(
            select(STLFile).order_by(STLFile.uploaded_at.desc()).limit(5)
        )
        recent = recent_result.scalars().all()

        return {
            "total_stl_files": total_files,
            "total_size_bytes": total_size,
            "top_tags": top_tags,
            "by_material": by_material,
            "by_category": by_category,
            "files_without_thumbnail": files_without_thumb,
            "recent_uploads": [
                {"id": s.id, "filename": s.filename,
                 "thumbnail_path": s.thumbnail_path, "uploaded_at": s.uploaded_at.isoformat()}
                for s in recent
            ],
        }


frontend_dir = Path(__file__).parent.parent / "frontend"

if frontend_dir.exists():
    _static = StaticFiles(directory=str(frontend_dir))

    @app.get("/static/{file_path:path}")
    async def serve_static(request: Request, file_path: str):
        response = await _static.get_response(file_path, request.scope)
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        response.headers["Pragma"] = "no-cache"
        return response

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        resp = FileResponse(str(frontend_dir / "index.html"))
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        return resp
