import json
import re


def parse_json_response(content: str) -> dict:
    raw = content
    content = content.strip()
    content = re.sub(r"^```(?:json)?\s*", "", content)
    content = re.sub(r"\s*```$", "", content)
    start, end = content.find("{"), content.rfind("}")

    if start == -1 or end <= start:
        raise ValueError(f"Нет JSON в ответе модели:\n{raw[:2000]}")

    return json.loads(content[start:end + 1])