import shutil
import tempfile
from pathlib import Path

from document_processing.converter import process_conversion
from document_processing.normalizer import process_normalization
from document_processing.exporter import process_markdown_export
from document_processing.table_processing import process_column_filter

from event_extraction.extraction.event_extractor import extract_event


def process_document(filename: str, content: bytes, locations: list[dict]) -> dict:
    suffix = Path(filename).suffix.lower()

    if suffix not in (".doc", ".docx", ".md"):
        raise ValueError(
            "Поддерживаются .doc, .docx, .md"
        )

    tmp_dir = Path(
        tempfile.mkdtemp(prefix="event-builder-")
    )

    tmp_input = tmp_dir / "input"
    tmp_raw = tmp_dir / "raw_converted"
    tmp_output = tmp_dir / "output"
    tmp_tables = tmp_dir / "output_tables"
    tmp_md = tmp_dir / "markdown"

    try:
        tmp_input.mkdir()

        uploaded = tmp_input / (
            Path(filename).name or f"upload{suffix}"
        )

        uploaded.write_bytes(content)

        if suffix == ".md":
            tmp_md.mkdir()

            shutil.copy(
                uploaded,
                tmp_md / f"{uploaded.stem}.md"
            )
        else:
            process_conversion(tmp_input, tmp_raw)

            process_normalization(tmp_raw, tmp_output)

            process_column_filter(tmp_output, tmp_tables)

            process_markdown_export(tmp_tables, tmp_md)

        md_files = sorted(tmp_md.glob("*.md"))

        if not md_files:
            raise RuntimeError("Markdown не создан")

        markdown = md_files[0].read_text(
            encoding="utf-8"
        )

        return extract_event(markdown, locations)

    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)