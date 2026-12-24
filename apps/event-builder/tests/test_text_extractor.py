import unittest
from unittest.mock import patch
from tempfile import TemporaryDirectory
from pathlib import Path

from docx import Document

from event_extraction.router import route_document
from event_extraction.prompts.single_text.meta import TEXT_META_PROMPT
from event_extraction.prompts.single_text.programs import TEXT_PROGRAMS_PROMPT
from event_extraction.prompts.single_text.program_schedule import TEXT_PROGRAM_SCHEDULE_PROMPT
from event_extraction.prompts.single_text.common_schedule import TEXT_COMMON_SCHEDULE_PROMPT
from event_extraction.schemas.single.meta import META_SCHEMA
from event_extraction.schemas.single.programs import PROGRAMS_LIST_SCHEMA
from event_extraction.schemas.single.program_schedule import SCHEDULE_SCHEMA
from event_extraction.schemas.single.common_schedule import COMMON_SCHEDULE_SCHEMA
from document_processing.table_processing import process_column_filter
from document_processing.exporter import process_markdown_export


class TextTests(unittest.TestCase):
    @patch("event_extraction.router.ask_cloudru", return_value={"extractor": "text_standard"})
    @patch("event_extraction.extraction.event_extractor.ask_gigachat")
    def test_text_reuses_contract(self, ask, router):
        meta = {"title": "Акция", "startDate": "2025-06-21",
                "endDate": "2025-06-22", "description": "Акция"}
        loc = {"name": "Парк", "address": None, "place": None}
        slot = {"itemDate": "2025-06-21", "startTime": None, "endTime": None,
                "names": ["Минута молчания"], "location": loc}
        ask.side_effect = [meta, {"programs": []}, {"schedule": []},
                           {"commonSchedule": [slot]}]
        out = route_document("Акция", [loc])
        self.assertEqual(out, {**meta, "programs": [], "commonSchedule": [slot]})
        self.assertEqual([x.args[0] for x in ask.call_args_list],
                         [TEXT_META_PROMPT, TEXT_PROGRAMS_PROMPT,
                          TEXT_PROGRAM_SCHEDULE_PROMPT, TEXT_COMMON_SCHEDULE_PROMPT])
        for call, schema in zip(ask.call_args_list, [META_SCHEMA, PROGRAMS_LIST_SCHEMA,
                                                     SCHEDULE_SCHEMA, COMMON_SCHEDULE_SCHEMA]):
            self.assertIs(call.args[2], schema)

    @patch("event_extraction.router.ask_cloudru", return_value={"extractor": "text_standard"})
    @patch("event_extraction.extraction.event_extractor.ask_gigachat")
    def test_common_receives_programs(self, ask, router):
        ask.side_effect = [
            {"title": "Фестиваль"}, {"programs": [{"name": "Мастер-класс", "description": ""}]},
            {"schedule": [{"programName": "Мастер-класс", "itemDate": "2025-06-21",
                           "startTime": None, "endTime": None, "names": ["Мастер-класс"],
                           "location": None}]}, {"commonSchedule": []}]
        out = route_document("Фестиваль", [])
        self.assertIn("Мастер-класс", ask.call_args_list[-1].args[1])
        self.assertEqual(len(out["programs"][0]["schedule"]), 1)

    def test_tableless_docx_reaches_markdown(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            src, dst, md = root / "input", root / "tables", root / "md"
            src.mkdir()
            doc = Document()
            doc.add_paragraph("ПОЛОЖЕНИЕ")
            doc.add_paragraph("Программа: текст без таблиц.")
            doc.save(str(src / "text.docx"))
            process_column_filter(src, dst)
            process_markdown_export(dst, md)
            self.assertIn("Программа: текст без таблиц.",
                          (md / "text.md").read_text(encoding="utf-8"))
