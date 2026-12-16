
from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from fastapi.responses import JSONResponse
from pathlib import Path
from starlette.concurrency import run_in_threadpool
from event_extraction.services.location_catalog import parse_catalog

from integrations.events_api.client import (
    create_event_draft,
    EventsApiError,
)
from workers.document_worker import process_document


router = APIRouter()


def send_to_events_api(payload: dict) -> dict:
    """Передаёт готовый JSON в NestJS без изменений."""
    return create_event_draft(payload)


@router.post("/drafts/from-json")
def drafts_from_json(payload: dict):
    try:
        result = send_to_events_api(payload)
        return JSONResponse(content=result, status_code=201)
    except EventsApiError as e:
        raise HTTPException(status_code=502, detail=str(e))


@router.post("/drafts/from-document")
async def drafts_from_document(file: UploadFile = File(...), locations: str = Form(...)):
    filename = file.filename or ""
    suffix = Path(filename).suffix.lower()

    if suffix not in (".doc", ".docx", ".md"):
        raise HTTPException(
            status_code=400,
            detail="Поддерживаются .doc, .docx, .md",
        )

    try:
        catalog = parse_catalog(locations)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e

    try:
        content = await file.read()
        payload = await run_in_threadpool(process_document, filename, content, catalog)
        result = await run_in_threadpool(send_to_events_api, payload)

        return JSONResponse(content=result, status_code=201)

    except EventsApiError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except (RuntimeError, ValueError) as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/extract")
async def extract_document(file: UploadFile = File(...), locations: str = Form(...)):
    """Extract editor data without creating an event draft."""
    filename = file.filename or ""
    if Path(filename).suffix.lower() not in (".doc", ".docx", ".md"):
        raise HTTPException(status_code=400, detail="Поддерживаются .doc, .docx, .md")

    try:
        catalog = parse_catalog(locations)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Файл пуст")

    try:
        payload = await run_in_threadpool(process_document, filename, content, catalog)
        if (not isinstance(payload, dict)
                or not isinstance(payload.get("programs"), list)
                or not isinstance(payload.get("commonSchedule"), list)):
            raise RuntimeError("Некорректный результат обработки документа")
        return payload
    except (RuntimeError, ValueError) as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

