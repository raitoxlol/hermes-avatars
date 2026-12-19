"""hermes-avatar dashboard backend — mounted at /api/plugins/hermes-avatar/.

One route: POST /render takes same-sized PNG frames (data URLs) painted by the
desktop half and returns one animated WebP data URL. Safari cannot write WebP
from a canvas, so without this Customize would save a still picture from a
phone. Assembly uses Pillow, which ships with Hermes.
"""

from __future__ import annotations

import base64
import binascii
import io
import re

from fastapi import APIRouter, HTTPException
from PIL import Image
from pydantic import BaseModel, Field

router = APIRouter()

MAX_FRAMES = 64
MAX_SIDE = 512
MAX_FRAME_BYTES = 1_000_000
MAX_TOTAL_BYTES = 24_000_000

_FRAME_RE = re.compile(r"^data:image/png;base64,(.+)$", re.DOTALL)


class RenderRequest(BaseModel):
    frames: list[str] = Field(min_length=2, max_length=MAX_FRAMES)
    fps: int = Field(default=10, ge=1, le=30)


@router.post("/render")
async def render(req: RenderRequest) -> dict:
    total = sum(len(f) for f in req.frames)
    if total > MAX_TOTAL_BYTES:
        raise HTTPException(413, f"frames too large together ({total} bytes of base64)")
    images = []
    size = None
    for frame in req.frames:
        match = _FRAME_RE.match(frame)
        if not match:
            raise HTTPException(400, "every frame must be a data:image/png;base64 URL")
        try:
            blob = base64.b64decode(match.group(1), validate=True)
        except (ValueError, binascii.Error):
            raise HTTPException(400, "frame is not valid base64") from None
        if len(blob) > MAX_FRAME_BYTES:
            raise HTTPException(413, f"frame too large ({len(blob)} bytes)")
        try:
            img = Image.open(io.BytesIO(blob))
            img.load()
        except Exception:
            raise HTTPException(400, "frame is not a readable PNG") from None
        if img.width > MAX_SIDE or img.height > MAX_SIDE:
            raise HTTPException(400, f"frame too big ({img.width}x{img.height}; max {MAX_SIDE})")
        if img.width != img.height:
            raise HTTPException(400, "frames must be square")
        img = img.convert("RGBA")
        if size is None:
            size = img.width
        elif img.width != size:
            raise HTTPException(400, "all frames must be the same size")
        images.append(img)

    out = io.BytesIO()
    duration = round(1000 / req.fps)
    images[0].save(
        out,
        format="WEBP",
        save_all=True,
        append_images=images[1:],
        loop=0,
        duration=duration,
        quality=80,
        method=4,
    )
    blob = out.getvalue()
    data = "data:image/webp;base64," + base64.b64encode(blob).decode("ascii")
    return {"data": data, "bytes": len(blob), "frames": len(images), "fps": req.fps, "size": size}
