from pathlib import Path

from dotenv import load_dotenv

from event_extraction.services.file_processor import process_file


BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent


def main() -> None:
    load_dotenv(PROJECT_DIR / ".env")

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
        process_file(input_path)


if __name__ == "__main__":
    main()