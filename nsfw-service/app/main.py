from __future__ import annotations

from pathlib import Path
from typing import BinaryIO

from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .config import settings
from .guard import MAX_BATCH_PIXELS, RequestLimits, checked_image, input_file
from .schemas import BatchPredictRequest, BatchPredictResponse, HealthResponse, UploadPredictResponse
from .service import service

app = FastAPI(
    title="Open NSFW 2 Service",
    version="1.1.0",
    description="OpenNSFW2 기반 이미지 판별 API",
)
app.add_middleware(RequestLimits)


@app.get("/", response_model=HealthResponse)
@app.get("/healthz", response_model=HealthResponse)
def healthz() -> HealthResponse:
    return HealthResponse(
        status="ok",
        model_loaded=service.is_loaded(),
        weights_home=str(settings.open_nsfw2_home),
    )


def _predict_one(stream: BinaryIO, filename: str) -> UploadPredictResponse:
    with checked_image(stream, filename, MAX_BATCH_PIXELS) as image:
        prepared = service.prepare(image)
    score, = service.predict_prepared([prepared])
    return UploadPredictResponse(filename=filename, score=score, label=service.classify_label(score))


@app.post("/predict/path", response_model=UploadPredictResponse)
def predict_path(path: str) -> UploadPredictResponse:
    with input_file(path) as stream:
        return _predict_one(stream, Path(path).name)


@app.post("/predict/paths", response_model=BatchPredictResponse)
def predict_paths(request: BatchPredictRequest) -> BatchPredictResponse:
    remaining = MAX_BATCH_PIXELS
    prepared = []
    for path in request.paths:
        with input_file(path) as stream, checked_image(stream, path, remaining) as image:
            remaining -= image.width * image.height
            prepared.append(service.prepare(image))
    scores = service.predict_prepared(prepared)
    results = [
        {"path": path, "score": score, "label": service.classify_label(score)}
        for path, score in zip(request.paths, scores, strict=True)
    ]
    return BatchPredictResponse(count=len(results), results=results)


UPLOAD_SCHEMA = {
    "requestBody": {"required": True, "content": {"multipart/form-data": {"schema": {
        "type": "object", "required": ["file"],
        "properties": {"file": {"type": "string", "format": "binary"}},
    }}}}
}


@app.post("/predict/upload", response_model=UploadPredictResponse, openapi_extra=UPLOAD_SCHEMA)
async def predict_upload(request: Request) -> UploadPredictResponse:
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type != "multipart/form-data":
        raise HTTPException(415, "Expected multipart/form-data")
    async with request.form(max_files=1, max_fields=0) as form:
        file = form.get("file")
        if not isinstance(file, UploadFile):
            raise HTTPException(422, "Expected one file")
        filename = Path((file.filename or "").replace("\\", "/")).name
        return await run_in_threadpool(_predict_one, file.file, filename)
