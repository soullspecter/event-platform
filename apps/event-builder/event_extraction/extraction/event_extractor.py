
import json

from event_extraction.client.gigachat_client import ask_gigachat
from event_extraction.services.location_catalog import resolve_locations, normalize_catalog

from event_extraction.prompts.meta import META_PROMPT
from event_extraction.prompts.programs import PROGRAMS_LIST_PROMPT
from event_extraction.prompts.program_schedule import PROGRAM_SCHEDULE_PROMPT
from event_extraction.prompts.common_schedule import COMMON_SCHEDULE_PROMPT

from event_extraction.schemas.meta import META_SCHEMA
from event_extraction.schemas.programs import PROGRAMS_LIST_SCHEMA
from event_extraction.schemas.program_schedule import SCHEDULE_SCHEMA
from event_extraction.schemas.common_schedule import COMMON_SCHEDULE_SCHEMA


def normalize_program_name(name: str) -> str:
    """Нормализует название программы для сопоставления."""
    name = name.casefold().strip()

    for char in ('«', '»', '"', "'", '“', '”'):
        name = name.replace(char, '')

    return ' '.join(name.split())


def extract_event(markdown: str, locations: list[dict]) -> dict:
    locations = normalize_catalog(locations)
    print("1/4 Извлекаю метаданные...")

    meta = ask_gigachat(
        META_PROMPT,
        markdown,
        META_SCHEMA,
    )

    print("2/4 Извлекаю программы...")

    programs_result = ask_gigachat(
        PROGRAMS_LIST_PROMPT,
        markdown,
        PROGRAMS_LIST_SCHEMA,
    )

    programs = programs_result.get("programs", [])

    programs_by_name = {}

    for program in programs:
        program_name = program.get("name", "").strip()

        if not program_name:
            raise ValueError("Обнаружена программа без названия")

        normalized_name = normalize_program_name(program_name)

        if normalized_name in programs_by_name:
            raise ValueError(
                f"Повторяется название программы: {program_name}"
            )

        program["name"] = program_name
        program["schedule"] = []
        programs_by_name[normalized_name] = program

    locations_context = json.dumps(
        locations,
        ensure_ascii=False,
        indent=2,
    )

    print("3/4 Извлекаю расписание программ...")

    program_names = "\n".join(
        f"- {program['name']}"
        for program in programs
    )

    schedule_markdown = (
        f"{locations_context}\n\n"
        f"Список программ:\n{program_names}\n\n"
        f"Исходный документ:\n{markdown}"
    )

    schedule_result = ask_gigachat(
        PROGRAM_SCHEDULE_PROMPT,
        schedule_markdown,
        SCHEDULE_SCHEMA,
    )

    unknown_programs = set()

    for item in schedule_result.get("schedule", []):
        program_name = (item.pop("programName", "") or "").strip()
        normalized_name = normalize_program_name(program_name)

        if normalized_name not in programs_by_name:
            unknown_programs.add(program_name)
            continue

        programs_by_name[normalized_name]["schedule"].append(item)

    if unknown_programs:
        print(
            "Пропущены слоты с неизвестной программой: "
            f"{sorted(unknown_programs)}"
        )

    print("4/4 Извлекаю общее расписание...")

    common_markdown = (
        f"{locations_context}\n\n"
        f"Исходный документ:\n{markdown}"
    )

    common_result = ask_gigachat(
        COMMON_SCHEDULE_PROMPT,
        common_markdown,
        COMMON_SCHEDULE_SCHEMA,
    )

    new_locations = {}
    for program in programs:
        resolve_locations(program["schedule"], locations, new_locations)
    resolve_locations(common_result.get("commonSchedule", []), locations, new_locations)

    return {
        **meta,
        "programs": programs,
        "commonSchedule": common_result.get("commonSchedule", []),
    }
