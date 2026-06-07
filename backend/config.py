from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    stl_data_dir: str = "/data/stl"
    thumbnail_dir: str = "/data/thumbnails"
    db_path: str = "/data/stl_manager.db"
    share_paths: str = ""
    max_upload_size_mb: int = 500
    thumbnail_size: int = 512
    host: str = "0.0.0.0"
    port: int = 8000
    log_level: str = "info"

    @property
    def share_paths_list(self) -> List[Path]:
        if not self.share_paths:
            return []
        return [Path(p.strip()) for p in self.share_paths.split(",") if p.strip()]

    @property
    def database_url(self) -> str:
        return f"sqlite+aiosqlite:///{self.db_path}"

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
