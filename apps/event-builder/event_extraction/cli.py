from pathlib import Path
import argparse
from event_extraction.services.location_catalog import read_catalog

from dotenv import load_dotenv

from event_extraction.services.file_processor import process_file


BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent


def main() -> None:
    load_dotenv(PROJECT_DIR / ".env")

    parser = argparse.ArgumentParser()
    parser.add_argument("--locations-json", type=Path, required=True)
    locations = read_catalog(parser.parse_args().locations_json)

    source = PROJECT_DIR / "data" / "markdown"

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
        process_file(input_path, locations)


if __name__ == "__main__":
    main()