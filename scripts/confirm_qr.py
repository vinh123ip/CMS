"""Replayable, local simulated gateway. Never distribute its HMAC secret to clients."""

import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import UUID

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
parser = argparse.ArgumentParser()
parser.add_argument("order_id", type=UUID)
parser.add_argument("amount_vnd", type=int)
parser.add_argument(
    "event_id", type=UUID, help="Reuse the same UUID when replaying a callback."
)
opts = parser.parse_args()
body = json.dumps(
    {
        "order_id": str(opts.order_id),
        "amount_vnd": opts.amount_vnd,
        "event_id": str(opts.event_id),
    },
    separators=(",", ":"),
).encode()
secret = os.environ["QR_CALLBACK_SECRET"]
signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
request = Request(
    "http://127.0.0.1:5000/api/v1/payments/qr/callback",
    data=body,
    headers={"Content-Type": "application/json", "X-QR-Signature": signature},
)
try:
    with urlopen(request, timeout=10) as response:
        print(response.status, response.read().decode())
except HTTPError as exc:
    raise SystemExit(f"{exc.code} {exc.read().decode()}") from None
