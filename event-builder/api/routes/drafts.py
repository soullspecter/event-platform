
from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import JSONResponse
from pathlib import Path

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
async def drafts_from_document(file: UploadFile = File(...)):
    filename = file.filename or ""
    suffix = Path(filename).suffix.lower()

    if suffix not in (".doc", ".docx", ".md"):
        raise HTTPException(
            status_code=400,
            detail="Поддерживаются .doc, .docx, .md",
        )

    try:
        content = await file.read()
        payload = process_document(filename, content)
        result = send_to_events_api(payload)

        return JSONResponse(content=result, status_code=201)

    except EventsApiError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))
