import hashlib
from typing import BinaryIO


def compute_sha256(file_obj: BinaryIO) -> str:
    h = hashlib.sha256()
    file_obj.seek(0)
    while chunk := file_obj.read(65536):
        h.update(chunk)
    file_obj.seek(0)
    return h.hexdigest()
