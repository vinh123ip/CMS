"""Make one generateContent call with a synthetic Vietnamese prompt."""

import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
if not key:
    raise SystemExit("Missing GEMINI_API_KEY. No model request was sent.")
model = quote(os.environ.get("GEMINI_MODEL", "gemini-3.1-flash-lite"), safe="")
payload = {
    "contents": [
        {
            "parts": [
                {"text": "Trả lời ngắn bằng tiếng Việt: Cà phê sữa có nguyên liệu gì?"}
            ]
        }
    ]
}
request = Request(
    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
    data=json.dumps(payload).encode(),
    headers={"Content-Type": "application/json", "x-goog-api-key": key},
)
try:
    with urlopen(request, timeout=30) as response:
        result = json.load(response)
except HTTPError as error:
    raise SystemExit(f"Gemini HTTP {error.code}, model={model}") from None
except (URLError, TimeoutError):
    raise SystemExit("Gemini connection failed or timed out.") from None
parts = result.get("candidates", [{}])[0].get("content", {}).get("parts", [])
answer = " ".join(part.get("text", "") for part in parts).strip()
if not answer:
    raise SystemExit("Gemini returned no answer.")
print(result.get("modelVersion", model), answer)
