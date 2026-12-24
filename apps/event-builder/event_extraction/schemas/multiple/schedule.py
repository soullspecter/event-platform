PROJECT_SCHEDULE_SCHEMA = {
    "type": "object",
    "properties": {
        "schedule": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "eventIndex": {"type": "integer"},
                    "itemDate": {"type": "string"},
                    "startTime": {"type": ["string", "null"]},
                    "endTime": {"type": ["string", "null"]},
                    "location": {
                        "type": ["object", "null"],
                        "properties": {
                            "name": {"type": ["string", "null"]},
                            "address": {"type": ["string", "null"]},
                            "place": {"type": ["string", "null"]},
                        },
                        "required": ["name", "address", "place"],
                    },
                },
                "required": [
                    "eventIndex", "itemDate", "startTime",
                    "endTime", "location",
                ],
            },
        },
    },
    "required": ["schedule"],
}
