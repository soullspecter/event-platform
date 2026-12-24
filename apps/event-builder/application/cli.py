import argparse
import json
from pathlib import Path

from dotenv import load_dotenv

from config.settings import INPUT_DIR
from application.pipeline import (
    prepare_documents,
    prepare_single_document,
    extract_markdown_files,
)
from event_extraction.services.location_catalog import read_catalog
from workers.document_worker import process_document


PROJECT_DIR = Path(__file__).resolve().parent.parent

DEFAULT_LOCATIONS = (
    PROJECT_DIR / "event_extraction" / "data" / "locations.json"
)

JSON_OUTPUT_DIR = (
    PROJECT_DIR / "event_extraction" / "data" / "json"
)


def main():
    load_dotenv(PROJECT_DIR / ".env")

    parser = argparse.ArgumentParser(
        description="Подготовка и извлечение мероприятий"
    )

    parser.add_argument(
        "--file",
        type=Path,
        help="Обработать один документ",
    )

    parser.add_argument(
        "--prepare-only",
        action="store_true",
        help="Обработать один документ без LLM и сохранить промежуточные файлы",
    )

    parser.add_argument(
        "--gigachat",
        action="store_true",
        help="После экспорта обработать Markdown через GigaChat",
    )

    parser.add_argument(
        "--send-to-api",
        action="store_true",
        help="Создать черновики через Events API",
    )

    parser.add_argument(
        "--locations-json",
        type=Path,
        default=DEFAULT_LOCATIONS,
    )

    args = parser.parse_args()

    if args.prepare_only:
        if not args.file:
            parser.error("--prepare-only требует --file")
        if args.gigachat or args.send_to_api:
            parser.error("--prepare-only несовместим с --gigachat и --send-to-api")

    print("🚀 Запуск event-builder...\n")

    # Обработка одного документа
    if args.file:
        source = args.file

        if not source.is_file():
            source = INPUT_DIR / args.file

        if not source.is_file():
            parser.error(f"Документ не найден: {source}")

        if args.prepare_only:
            print(f"Обрабатываю: {source.name}")
            try:
                markdown_path = prepare_single_document(source)
            except (OSError, ValueError, RuntimeError) as exc:
                parser.exit(1, f"Ошибка подготовки: {exc}\n")
            print(f"\n✓ Markdown сохранён: {markdown_path}")
            print("✓ LLM не запускалась.")
            return

        if not args.locations_json.is_file():
            parser.error(
                f"Справочник локаций не найден: {args.locations_json}"
            )

        print(f"Обрабатываю: {source.name}")

        result = process_document(
            source.name,
            source.read_bytes(),
            read_catalog(args.locations_json),
        )

        JSON_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

        output_path = JSON_OUTPUT_DIR / f"{source.stem}.json"

        output_path.write_text(
            json.dumps(result, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        print(f"\n✓ JSON сохранён: {output_path}")
        return

    # Пакетная обработка документов
    if args.gigachat or args.send_to_api:
        if not args.locations_json.is_file():
            parser.error(
                f"Справочник локаций не найден: {args.locations_json}"
            )

    markdown_dir = prepare_documents()

    if args.gigachat or args.send_to_api:
        print("\n=== ШАГ 4: Извлечение программы через GigaChat ===")

        extract_markdown_files(
            markdown_dir,
            read_catalog(args.locations_json),
        )

    print("\n✓ Готово. Публикация мероприятий не выполняется.")


if __name__ == "__main__":
    main()