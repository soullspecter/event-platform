PROJECT_META_SCHEMA = {
    "type": "object",
    "properties": {
        "projectTitle": {"type": ["string", "null"]},
        "events": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "startDate": {"type": ["string", "null"]},
                    "endDate": {"type": ["string", "null"]},
                    "description": {"type": ["string", "null"]},
                },
                "required": ["title", "startDate", "endDate", "description"],
            },
        },
    },
    "required": ["projectTitle", "events"],
}
