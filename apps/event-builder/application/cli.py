
import argparse
from event_extraction.services.location_catalog import read_catalog
from pathlib import Path

from dotenv import load_dotenv

from application.pipeline import (
    prepare_documents,
    extract_markdown_files,
)


PROJECT_DIR = Path(__file__).resolve().parent.parent


def main():
    load_dotenv(PROJECT_DIR / ".env")

    parser = argparse.ArgumentParser(
        description="Подготовка документов и создание черновиков мероприятий"
    )

    parser.add_argument(
        "--gigachat",
        action="store_true",
        help="После экспорта обработать Markdown через GigaChat",
    )

    parser.add_argument(
        "--send-to-api",
        action="store_true",
        help="Создать черновики через Events API (без публикации)",
    )

    parser.add_argument("--locations-json", type=Path)
    args = parser.parse_args()
    if (args.gigachat or args.send_to_api) and args.locations_json is None:
        parser.error("--locations-json is required for extraction")

    print("🚀 Запуск event-builder...\n")

    markdown_dir = prepare_documents()

    if args.gigachat or args.send_to_api:
        print("\n=== ШАГ 4: Извлечение программы через GigaChat ===")
        extract_markdown_files(markdown_dir, read_catalog(args.locations_json))

    print("\n✓ Готово. Публикация мероприятий не выполняется.")


if __name__ == "__main__":
    main()
