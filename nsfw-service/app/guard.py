"""Resource and filesystem boundaries for the HTTP service."""
from __future__ import annotations

import asyncio
import errno
import os
import stat
from contextlib import contextmanager
from pathlib import Path
from typing import BinaryIO, Iterator

from fastapi import HTTPException
from PIL import Image
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import settings

INPUT_ROOT = Path("/data/input")
MAX_BATCH = 16
MAX_SIDE = 8192
MAX_PIXELS = 20_000_000
MAX_BATCH_PIXELS = 64_000_000
MAX_IN_FLIGHT = 4
MAX_METADATA = 64 * 1024
FORMATS = {
    ".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP",
    ".bmp": "BMP", ".gif": "GIF", ".avif": "AVIF", ".tiff": "TIFF",
}


class RequestLimits:
    """Count bytes before the form/JSON parser, including chunked requests."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.active = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return

        limit = MAX_METADATA
        if scope["path"].rstrip("/") == "/predict/upload":
            limit += settings.max_upload_bytes
        for name, value in scope["headers"]:
            if name.lower() != b"content-length":
                continue
            if len(value) > 20 or not value.isdigit():
                await JSONResponse({"detail": "Invalid length"}, 400)(scope, receive, send)
                return
            if int(value) > limit:
                await JSONResponse({"detail": "Request too large"}, 413)(scope, receive, send)
                return

        # The check and increment run together on the ASGI event loop.
        if self.active >= MAX_IN_FLIGHT:
            await JSONResponse({"detail": "Service busy"}, 429)(scope, receive, send)
            return
        self.active += 1
        remaining = limit
        deadline = asyncio.get_running_loop().time() + 30

        async def bounded_receive() -> Message:
            nonlocal remaining
            try:
                async with asyncio.timeout_at(deadline):
                    message = await receive()
            except TimeoutError:
                raise HTTPException(408, "Request body timed out") from None
            if message["type"] == "http.request":
                remaining -= len(message.get("body", b""))
                if remaining < 0:
                    raise HTTPException(413, "Request too large")
            return message

        try:
            await self.app(scope, bounded_receive, send)
        finally:
            self.active -= 1


def _open_input(path: Path) -> BinaryIO:
    if not path.is_relative_to(INPUT_ROOT) or ".." in path.parts or path == INPUT_ROOT:
        raise HTTPException(403, "Path outside input directory")
    parts = path.relative_to(INPUT_ROOT).parts
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    # Walk the bind mount by descriptor. Do not resolve and then reopen by name.
    parent = os.open(INPUT_ROOT, flags | os.O_DIRECTORY)
    try:
        for part in parts[:-1]:
            child = os.open(part, flags | os.O_DIRECTORY, dir_fd=parent)
            os.close(parent)
            parent = child
        fd = os.open(parts[-1], flags, dir_fd=parent)
    finally:
        os.close(parent)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise HTTPException(400, "Expected a regular file")
        return os.fdopen(fd, "rb")
    except BaseException:
        os.close(fd)
        raise


@contextmanager
def input_file(raw: str) -> Iterator[BinaryIO]:
    try:
        stream = _open_input(Path(raw))
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, "Image not found") from None
    except OSError as exc:
        if exc.errno in (errno.EACCES, errno.EPERM, errno.ELOOP, errno.ENOTDIR):
            raise HTTPException(403, "Path not allowed") from None
        raise HTTPException(400, "Cannot open image") from None
    with stream:
        yield stream


@contextmanager
def checked_image(stream: BinaryIO, filename: str, remaining: int) -> Iterator[Image.Image]:
    fmt = FORMATS.get(Path(filename).suffix.lower())
    if not fmt:
        raise HTTPException(415, "Unsupported image type")
    # UploadFile already spools to disk. Reuse it and never copy the entire file.
    size = stream.seek(0, os.SEEK_END)
    if size > settings.max_upload_bytes:
        raise HTTPException(413, "Image file too large")
    stream.seek(0)
    try:
        image = Image.open(stream, formats=[fmt])
    except Image.DecompressionBombError:
        raise HTTPException(413, "Image dimensions too large") from None
    except (OSError, ValueError, SyntaxError, OverflowError, EOFError):
        raise HTTPException(415, "Invalid or mismatched image") from None
    with image:
        if max(image.size) > MAX_SIDE or image.width * image.height > min(remaining, MAX_PIXELS):
            raise HTTPException(413, "Image pixel limit exceeded")
        try:
            image.load()
        except (OSError, ValueError, SyntaxError, OverflowError, EOFError):
            raise HTTPException(415, "Invalid image data") from None
        yield image
