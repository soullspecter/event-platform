
META_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": ["string", "null"]},
        "startDate": {"type": ["string", "null"]},
        "endDate": {"type": ["string", "null"]},
        "description": {"type": ["string", "null"]},
    },
    "required": ["title", "startDate", "endDate", "description"],
}