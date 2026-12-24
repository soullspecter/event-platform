import unittest
from copy import deepcopy
from unittest.mock import patch

from event_extraction.router import route_document, ROUTER_SCHEMA
from event_extraction.prompts.multiple_table.meta import PROJECT_META_PROMPT
from event_extraction.prompts.multiple_table.events import PROJECT_EVENTS_PROMPT
from event_extraction.prompts.multiple_table.schedule import PROJECT_SCHEDULE_PROMPT
from event_extraction.prompts.multiple_text.meta import TEXT_PROJECT_META_PROMPT
from event_extraction.prompts.multiple_text.events import TEXT_PROJECT_EVENTS_PROMPT
from event_extraction.prompts.multiple_text.schedule import TEXT_PROJECT_SCHEDULE_PROMPT
from event_extraction.schemas.multiple.project import PROJECT_SCHEMA
from event_extraction.schemas.multiple.meta import PROJECT_META_SCHEMA
from event_extraction.schemas.multiple.events import PROJECT_EVENTS_SCHEMA
from event_extraction.schemas.multiple.schedule import PROJECT_SCHEDULE_SCHEMA


class ProjectRoutesTests(unittest.TestCase):
    @patch("event_extraction.router.ask_cloudru")
    @patch("event_extraction.extraction.project_extractor.ask_gigachat")
    def test_project_routes_keep_duplicate_titles_and_schema(self, ask, router):
        meta = {"projectTitle": "Проект"}
        events = [
            {"title": "Событие", "startDate": "2025-01-01", "endDate": "2025-01-01",
             "description": "Первое"},
            {"title": "Событие", "startDate": "2025-02-01", "endDate": "2025-02-01",
             "description": "Второе"},
            {"title": "Без даты", "startDate": None, "endDate": None,
             "description": None},
        ]
        loc = {"name": "Клуб", "address": None, "place": None}
        slot = {"itemDate": "2025-02-01", "startTime": None, "endTime": None,
                "location": loc}
        for mode, prompts in (
            ("project", (PROJECT_META_PROMPT, PROJECT_EVENTS_PROMPT, PROJECT_SCHEDULE_PROMPT)),
            ("text_project", (TEXT_PROJECT_META_PROMPT, TEXT_PROJECT_EVENTS_PROMPT,
                              TEXT_PROJECT_SCHEDULE_PROMPT)),
        ):
            with self.subTest(mode=mode):
                router.return_value = {"extractor": mode}
                ask.reset_mock()
                ask.side_effect = [meta, {"events": deepcopy(events)},
                                   {"schedule": [{"eventIndex": 1, **slot}]}]
                out = route_document("Проект с двумя событиями", [loc])
                self.assertEqual(out["projectTitle"], "Проект")
                self.assertEqual(out["events"][0]["schedule"], [])
                self.assertEqual(out["events"][1]["schedule"], [slot])
                self.assertEqual(out["events"][2]["schedule"], [])
                self.assertEqual([call.args[0] for call in ask.call_args_list], list(prompts))
                self.assertEqual([call.args[2] for call in ask.call_args_list],
                                 [PROJECT_META_SCHEMA, PROJECT_EVENTS_SCHEMA, PROJECT_SCHEDULE_SCHEMA])
                self.assertIn('"eventIndex": 1', ask.call_args.args[1])
                self.assertIn('"name": "Клуб"', ask.call_args.args[1])
                self.assertIn("Проект с двумя событиями", ask.call_args.args[1])

    @patch("event_extraction.router.ask_cloudru", return_value={"extractor": "project"})
    @patch("event_extraction.extraction.project_extractor.ask_gigachat")
    def test_unknown_event_index_raises(self, ask, router):
        ask.side_effect = [
            {"projectTitle": "Проект"}, {"events": [{"title": "Событие"}]},
            {"schedule": [{"eventIndex": -1}]},
        ]
        with self.assertRaisesRegex(ValueError, "eventIndex"):
            route_document("Проект", [])

    def test_router_enum_and_final_schema(self):
        self.assertEqual(set(ROUTER_SCHEMA["properties"]["extractor"]["enum"]), {
            "standard", "project", "text_standard", "text_project", "insufficient_data"
        })
        event = PROJECT_SCHEMA["properties"]["events"]["items"]
        self.assertIn("schedule", event["properties"])
        self.assertNotIn("eventIndex", event["properties"]["schedule"]["items"]["properties"])
