import argparse
import csv
import json
import os
import re
import time
from pathlib import Path

from dotenv import load_dotenv
from gigachat import GigaChat
from gigachat.models import Chat, Messages, MessagesRole

from gigachat_test.schema import (
    META_SCHEMA,
    PROGRAMS_LIST_SCHEMA,
    SCHEDULE_SCHEMA,
    COMMON_SCHEDULE_SCHEMA,
)
from gigachat_test.prompt import (
    META_PROMPT,
    PROGRAMS_LIST_PROMPT,
    PROGRAM_SCHEDULE_PROMPT,
    COMMON_SCHEDULE_PROMPT,
)


BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "data" / "json"


def parse_json_response(content: str) -> dict:
    raw = content
    content = content.strip()
    content = re.sub(r"^```(?:json)?\s*", "", content)
    content = re.sub(r"\s*```$", "", content)
    start, end = content.find("{"), content.rfind("}")
    if start == -1 or end <= start:
        raise ValueError(f"Нет JSON в ответе модели:\n{raw[:2000]}")
    return json.loads(content[start:end + 1])


def ask_gigachat(
    prompt: str,
    markdown: str,
    schema: dict,
    max_retries: int = 5,
) -> dict:
    credentials = os.getenv("GIGACHAT_CREDENTIALS", "").strip()
    if not credentials:
        raise RuntimeError("Не задан GIGACHAT_CREDENTIALS в .env")

    model_name = os.getenv("GIGACHAT_MODEL", "GigaChat-3-Ultra")
    base_url = os.getenv("GIGACHAT_BASE_URL", "https://api.giga.chat/v1")
    timeout = int(os.getenv("GIGACHAT_TIMEOUT", "240"))
    max_tokens = int(os.getenv("GIGACHAT_MAX_TOKENS", "4096"))
    temperature = float(os.getenv("GIGACHAT_TEMPERATURE", "0.2"))

    last_content = None

    for attempt in range(1, max_retries + 1):
        nonce = (
            f"\n\n<!-- request_id: "
            f"{int(time.time() * 1000)}-{os.urandom(4).hex()} -->"
        )

        try:
            with GigaChat(
                credentials=credentials,
                verify_ssl_certs=False,
                model=model_name,
                base_url=base_url,
                timeout=timeout,
            ) as giga:
                response = giga.chat(
                    Chat(
                        model=model_name,
                        messages=[
                            Messages(
                                role=MessagesRole.SYSTEM,
                                content=prompt,
                            ),
                            Messages(
                                role=MessagesRole.USER,
                                content=markdown + nonce,
                            ),
                        ],
                        max_tokens=max_tokens,
                        temperature=temperature,
                        response_format={
                            "type": "json_schema",
                            "schema": schema,
                            "strict": True,
                        },
                    )
                )

            content = response.choices[0].message.content
            last_content = content

            try:
                return parse_json_response(content)
            except (ValueError, json.JSONDecodeError) as e:
                print(f"[attempt {attempt}] Невалидный JSON: {e}")
                if attempt == max_retries:
                    raise ValueError(
                        f"Модель вернула невалидный JSON после "
                        f"{max_retries} попыток.\n"
                        f"Фрагмент ответа:\n{(last_content or '')[:2000]}"
                    ) from e
                time.sleep(2)
                continue

        except (ValueError, json.JSONDecodeError):
            raise
        except Exception as e:
            if attempt == max_retries:
                raise
            print(f"[attempt {attempt}] Ошибка запроса: {e}")
            time.sleep(2)


def load_locations_csv() -> list[dict]:
    csv_path = BASE_DIR / "data" / "locations.csv"

    if not csv_path.exists():
        raise FileNotFoundError(
            f"CSV-справочник не найден: {csv_path}"
        )

    with csv_path.open(
        "r",
        encoding="utf-8-sig",
        newline="",
    ) as file:
        reader = csv.DictReader(file)

        required_columns = {"name", "address", "place"}

        if not required_columns.issubset(reader.fieldnames or []):
            raise ValueError(
                "В locations.csv должны быть колонки: "
                "name,address,place"
            )

        locations = []

        for row in reader:
            locations.append({
                "name": (row.get("name") or "").strip() or None,
                "address": (row.get("address") or "").strip() or None,
                "place": (row.get("place") or "").strip() or None,
            })

    return locations


def extract_event(markdown: str) -> dict:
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

        if program_name in programs_by_name:
            raise ValueError(
                f"Повторяется название программы: {program_name}"
            )

        program["name"] = program_name
        program["schedule"] = []
        programs_by_name[program_name] = program

    csv_locations = load_locations_csv()

    locations_context = json.dumps(
        csv_locations,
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

        if program_name not in programs_by_name:
            unknown_programs.add(program_name)
            continue

        programs_by_name[program_name]["schedule"].append(item)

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

    return {
        **meta,
        "programs": programs,
        "commonSchedule": common_result.get("commonSchedule", []),
    }


def process_file(input_path: Path) -> Path:
    markdown = input_path.read_text(encoding="utf-8")

    result = extract_event(markdown)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    output_path = OUTPUT_DIR / f"{input_path.stem}.json"

    output_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"JSON сохранён: {output_path}")

    return output_path


def main() -> None:
    load_dotenv(BASE_DIR.parent / ".env")

    source = BASE_DIR.parent / "data" / "markdown"

    if not source.is_dir():
        raise FileNotFoundError(
            f"Папка с Markdown-файлами не найдена: {source}"
        )

    files = sorted(source.glob("*.md"))

    if not files:
        print(f"В папке нет .md файлов: {source}")
        return

    for input_path in files:
        print(f"\nОбрабатываю: {input_path.name}")
        process_file(input_path)


if __name__ == "__main__":
    main()