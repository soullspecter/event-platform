COMMON_SCHEDULE_SCHEMA = {
    "type": "object",
    "properties": {
        "commonSchedule": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "itemDate": {"type": "string"},
                    "startTime": {"type": ["string", "null"]},
                    "endTime": {"type": ["string", "null"]},
                    "names": {
                        "type": "array",
                        "items": {"type": "string"},
                        "minItems": 1,
                    },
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
                    "itemDate",
                    "startTime",
                    "endTime",
                    "names",
                    "location",
                ],
            },
        }
    },
    "required": ["commonSchedule"],
}