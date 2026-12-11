import base64
import binascii
import re
import uuid
from pathlib import Path

from fastapi import HTTPException


MEDIA_DIR = Path(__file__).resolve().parents[1] / "media"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
_DATA_URL = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")
_EXTENSIONS = {"png": ".png", "jpeg": ".jpg", "webp": ".webp"}


def store_image_data(image_data: str | None) -> str | None:
    if not image_data:
        return None

    match = _DATA_URL.fullmatch(image_data)
    if not match:
        raise HTTPException(status_code=422, detail="L’image doit être au format PNG, JPEG ou WebP.")

    image_type, encoded = match.groups()
    try:
        content = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="Le fichier image est invalide.")

    if not content or len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="L’image ne doit pas dépasser 5 Mo.")

    signatures = {
        "png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "jpeg": content.startswith(b"\xff\xd8\xff"),
        "webp": content.startswith(b"RIFF") and content[8:12] == b"WEBP",
    }
    if not signatures[image_type]:
        raise HTTPException(status_code=422, detail="Le contenu du fichier ne correspond pas à son format.")

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{_EXTENSIONS[image_type]}"
    (MEDIA_DIR / filename).write_bytes(content)
    return f"/media/{filename}"


def delete_stored_image(image_url: str | None) -> None:
    if not image_url or not image_url.startswith("/media/"):
        return
    filename = image_url.removeprefix("/media/")
    if filename and Path(filename).name == filename:
        (MEDIA_DIR / filename).unlink(missing_ok=True)
