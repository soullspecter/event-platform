"""Existing extractor entry point; all requests still use Cloud.ru."""
import os
from event_extraction.client.cloudru_client import ask_cloudru


def ask_gigachat(prompt: str, markdown: str, schema: dict, max_retries: int = 5) -> dict:
    return ask_cloudru(prompt, markdown, schema, max_retries=max_retries,
                       model=os.getenv("LLM_EXTRACTOR_MODEL") or None)
