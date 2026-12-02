import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "data/sop/approved.json"


def approved_sources():
    return {
        c["chunk_id"]: c
        for c in json.loads(REGISTRY.read_text(encoding="utf8"))
        if c["approved"]
    }


def accessible(chunk, branch, role):
    return chunk is not None and chunk["branch_id"] == branch and role in chunk["roles"]


def citation(chunk):
    return {k: chunk[k] for k in ("document_id", "version", "chunk_id", "excerpt")}


def registry_version():
    return hashlib.sha256(REGISTRY.read_bytes()).hexdigest()[:12]
