import re

BULLET_RE = re.compile(r"^\s*[-–—•▪◦●○]\s*")
NUMBER_RE = re.compile(r"^\s*\d+(?:\s*\.\s*\d+)*\s*[.)]?\s*")
WHITESPACE_RE = re.compile(r"\s+")

def clean_text(text: str) -> str:
    return WHITESPACE_RE.sub(" ", (text or "")).strip()


def clean_activity(text: str) -> str:
    text = (text or "").strip()

    while text:
        previous = text
        text = NUMBER_RE.sub("", text, count=1)
        text = BULLET_RE.sub("", text, count=1)
        text = text.strip()

        if text == previous:
            break

    return clean_text(text)
