import json
from pathlib import Path

from event_extraction.extraction.event_extractor import extract_event


BASE_DIR = Path(__file__).resolve().parents[1]
OUTPUT_DIR = BASE_DIR / "data" / "json"


def process_file(input_path: Path, locations: list[dict]) -> Path:
    markdown = input_path.read_text(encoding="utf-8")

    result = extract_event(markdown, locations)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    output_path = OUTPUT_DIR / f"{input_path.stem}.json"

    output_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"JSON сохранён: {output_path}")

    return output_path