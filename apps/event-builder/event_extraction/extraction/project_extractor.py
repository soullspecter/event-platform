import json

from event_extraction.client.gigachat_client import ask_gigachat
from event_extraction.prompts.multiple_table.meta import PROJECT_META_PROMPT
from event_extraction.prompts.multiple_table.schedule import PROJECT_SCHEDULE_PROMPT
from event_extraction.prompts.multiple_text.meta import TEXT_PROJECT_META_PROMPT
from event_extraction.prompts.multiple_text.schedule import TEXT_PROJECT_SCHEDULE_PROMPT
from event_extraction.schemas.multiple.meta import PROJECT_META_SCHEMA
from event_extraction.schemas.multiple.schedule import PROJECT_SCHEDULE_SCHEMA
from event_extraction.services.location_catalog import normalize_catalog, resolve_locations


def extract_project(
    markdown: str,
    locations: list[dict],
    *,
    prompts: tuple[str, str] | None = None,
) -> dict:
    meta_prompt, schedule_prompt = (
        prompts if prompts is not None else (
            PROJECT_META_PROMPT,
            PROJECT_SCHEDULE_PROMPT,
        )
    )
    locations = normalize_catalog(locations)

    print("1/2 Извлекаю метаданные проекта и мероприятий...")
    meta = ask_gigachat(meta_prompt, markdown, PROJECT_META_SCHEMA)

    events = meta.get("events")
    if not isinstance(events, list) or not events:
        raise ValueError("Project: не извлечено ни одного мероприятия")

    for event in events:
        if (
            not isinstance(event, dict)
            or not isinstance(event.get("title"), str)
            or not event["title"].strip()
        ):
            raise ValueError("Project: мероприятие без названия")

    indexed_events = [
        {**event, "eventIndex": i} for i, event in enumerate(events)
    ]
    context = (
        "Справочник канонических локаций из БД:\n"
        + json.dumps(locations, ensure_ascii=False, indent=2)
        + "\n\nСписок мероприятий:\n"
        + json.dumps(indexed_events, ensure_ascii=False, indent=2)
        + "\n\nИсходный документ:\n"
        + markdown
    )

    print("2/2 Извлекаю расписание мероприятий проекта...")
    schedule_result = ask_gigachat(schedule_prompt, context, PROJECT_SCHEDULE_SCHEMA)
    schedule = schedule_result.get("schedule")
    if not isinstance(schedule, list):
        raise ValueError("Project: отсутствует массив schedule")

    for event in events:
        event["schedule"] = []

    for item in schedule:
        if not isinstance(item, dict):
            raise ValueError("Project: некорректный слот")
        index = item.get("eventIndex")
        if type(index) is not int or not 0 <= index < len(events):
            raise ValueError(f"Project: неизвестный eventIndex {index!r}")
        events[index]["schedule"].append({
            key: value for key, value in item.items() if key != "eventIndex"
        })

    new_locations = {}
    for event in events:
        resolve_locations(event["schedule"], locations, new_locations)

    print(f"[Project] Извлечено мероприятий: {len(events)}")
    return {"projectTitle": meta.get("projectTitle"), "events": events}


def extract_text_project(markdown: str, locations: list[dict]) -> dict:
    return extract_project(
        markdown,
        locations,
        prompts=(
            TEXT_PROJECT_META_PROMPT,
            TEXT_PROJECT_SCHEDULE_PROMPT,
        ),
    )
