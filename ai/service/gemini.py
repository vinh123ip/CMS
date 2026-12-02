import json
import logging
import os
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


def generate(instruction, data, schema):
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not key:
        return None
    model = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
    payload = {
        "systemInstruction": {"parts": [{"text": instruction}]},
        "contents": [{"parts": [{"text": json.dumps(data, ensure_ascii=False)}]}],
        "generationConfig": {
            "temperature": 0,
            "maxOutputTokens": 512,
            "responseMimeType": "application/json",
            "responseSchema": schema,
        },
    }
    req = Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{quote(model, safe='')}:generateContent",
        data=json.dumps(payload).encode(),
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
    )
    try:
        with urlopen(req, timeout=15) as response:
            result = json.load(response)
        content = result["candidates"][0]["content"]["parts"]
        reply = json.loads(
            "".join(part.get("text", "") for part in content if not part.get("thought"))
        )
        if isinstance(reply, dict):
            return reply, result.get("modelVersion") or model
    except HTTPError as exc:
        logging.getLogger(__name__).warning(
            "Gemini HTTP %s for model %s", exc.code, model
        )
        return None
    except (
        URLError,
        TimeoutError,
        OSError,
        ValueError,
        KeyError,
        IndexError,
        TypeError,
    ):
        return None
    return None
