from stl import mesh
import numpy as np


def analyze(filepath: str) -> dict:
    try:
        m = mesh.Mesh.from_file(filepath)
        volume, _, _ = m.get_mass_properties()
        min_coords = m.min_
        max_coords = m.max_
        return {
            "triangle_count": len(m.vectors),
            "volume_cm3": round(abs(float(volume)) / 1000, 4),
            "bbox_x_mm": round(float(max_coords[0] - min_coords[0]), 2),
            "bbox_y_mm": round(float(max_coords[1] - min_coords[1]), 2),
            "bbox_z_mm": round(float(max_coords[2] - min_coords[2]), 2),
        }
    except Exception:
        return {
            "triangle_count": None,
            "volume_cm3": None,
            "bbox_x_mm": None,
            "bbox_y_mm": None,
            "bbox_z_mm": None,
        }
