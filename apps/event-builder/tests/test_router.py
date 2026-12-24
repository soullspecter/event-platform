import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
import json

from event_extraction.router import route_document, ROUTER_SCHEMA
from event_extraction.services.file_processor import process_file
from event_extraction.prompts.single_table.meta import META_PROMPT
from event_extraction.prompts.single_table.programs import PROGRAMS_LIST_PROMPT
from event_extraction.prompts.single_table.program_schedule import PROGRAM_SCHEDULE_PROMPT
from event_extraction.prompts.single_table.common_schedule import COMMON_SCHEDULE_PROMPT
from event_extraction.schemas.single.meta import META_SCHEMA
from event_extraction.schemas.single.programs import PROGRAMS_LIST_SCHEMA
from event_extraction.schemas.single.program_schedule import SCHEDULE_SCHEMA
from event_extraction.schemas.single.common_schedule import COMMON_SCHEDULE_SCHEMA


class RouterTests(unittest.TestCase):
    @patch("event_extraction.router.ask_cloudru", return_value={"extractor":"standard"})
    @patch("event_extraction.extraction.event_extractor.ask_gigachat")
    def test_standard_exact_original_calls(self, extract_ask, classify):
        md = "Форум с программой."
        meta = {"title":"Форум","startDate":"2025-11-28","endDate":"2025-11-28","description":"Описание"}
        extract_ask.side_effect = [meta, {"programs":[]}, {"schedule":[]}, {"commonSchedule":[]}]
        result = route_document(md, [])
        self.assertEqual(classify.call_count,1)
        self.assertEqual(classify.call_args.args[1],md)
        self.assertEqual(classify.call_args.args[2],ROUTER_SCHEMA)
        self.assertEqual([x.args[0] for x in extract_ask.call_args_list],
                         [META_PROMPT,PROGRAMS_LIST_PROMPT,PROGRAM_SCHEDULE_PROMPT,COMMON_SCHEDULE_PROMPT])
        self.assertEqual([x.args[2] for x in extract_ask.call_args_list],
                         [META_SCHEMA,PROGRAMS_LIST_SCHEMA,SCHEDULE_SCHEMA,COMMON_SCHEDULE_SCHEMA])
        self.assertEqual(extract_ask.call_args_list[0].args[1],md)
        self.assertEqual(extract_ask.call_args_list[1].args[1],md)
        self.assertEqual(result,{**meta,"programs":[],"commonSchedule":[]})

    @patch("event_extraction.router.ask_cloudru", return_value={"extractor":"standard"})
    @patch("event_extraction.extraction.event_extractor.ask_gigachat")
    def test_original_duplicate_error_unchanged(self, extract_ask, classify):
        extract_ask.side_effect = [
            {"title":"Форум"},
            {"programs":[{"name":"Площадка","description":"А"},{"name":"Площадка","description":"Б"}]},
        ]
        with self.assertRaisesRegex(ValueError,"Повторяется название программы"):
            route_document("Форум",[])
        self.assertEqual(extract_ask.call_count,2)

    @patch("event_extraction.extraction.event_extractor.ask_gigachat")
    @patch("event_extraction.router.ask_cloudru")
    def test_unimplemented_modes_do_not_call_standard(self,classify,extract_ask):
        for mode in ("insufficient_data",):
            with self.subTest(mode=mode):
                classify.return_value={"extractor":mode}
                with self.assertRaises(ValueError):
                    route_document("Положение",[])
        extract_ask.assert_not_called()

    def test_file_processor_saves_original_shape(self):
        expected = {"title":"Форум","programs":[],"commonSchedule":[]}
        with TemporaryDirectory() as tmp:
            p=Path(tmp)/"source.md"
            p.write_text("Форум",encoding="utf-8")
            with patch("event_extraction.services.file_processor.OUTPUT_DIR",Path(tmp)/"out"), \
                 patch("event_extraction.services.file_processor.route_document",return_value=expected) as wrapped:
                result=process_file(p,[])
            wrapped.assert_called_once_with("Форум",[])
            self.assertEqual(json.loads(result.read_text(encoding="utf-8")),expected)


if __name__ == "__main__":
    unittest.main()
