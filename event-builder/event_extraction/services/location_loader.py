import csv
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]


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