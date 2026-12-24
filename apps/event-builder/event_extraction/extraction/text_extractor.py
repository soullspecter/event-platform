from event_extraction.extraction.event_extractor import extract_event
from event_extraction.prompts.single_text.meta import TEXT_META_PROMPT
from event_extraction.prompts.single_text.programs import TEXT_PROGRAMS_PROMPT
from event_extraction.prompts.single_text.program_schedule import TEXT_PROGRAM_SCHEDULE_PROMPT
from event_extraction.prompts.single_text.common_schedule import TEXT_COMMON_SCHEDULE_PROMPT


def extract_text(markdown: str, locations: list[dict]) -> dict:
    return extract_event(
        markdown,
        locations,
        prompts=(
            TEXT_META_PROMPT,
            TEXT_PROGRAMS_PROMPT,
            TEXT_PROGRAM_SCHEDULE_PROMPT,
            TEXT_COMMON_SCHEDULE_PROMPT,
        ),
    )
