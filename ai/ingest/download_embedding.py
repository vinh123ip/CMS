"""Cache the pinned Vietnamese-capable encoder and its tokenizer for offline ingestion."""

import hashlib
import subprocess
from pathlib import Path

REPO = "Xenova/paraphrase-multilingual-MiniLM-L12-v2"
REVISION = "2c4055b12046f11709e9df2c122e59ffbdc2f900"
DEST = Path(__file__).resolve().parents[2] / ".runtime" / "models" / REVISION
SHA256 = {
    "onnx/model_quantized.onnx": "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc",
    "config.json": "05b570bff786faa5c4604152aa16f19f77ed6dfc31e47dd0f3dd987078693ac7",
    "tokenizer.json": "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441",
    "tokenizer_config.json": "3f5961b9ac86288cccdb97f32fb848d6187c78e1603958c53f3ea1f296b7d8a2",
    "special_tokens_map.json": "06e405a36dfe4b9604f484f6a1e619af1a7f7d09e34a8555eb0b77b66318067f",
}


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def download():
    for name, expected in SHA256.items():
        target = DEST / name
        if target.exists() and sha256(target) == expected:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(".part")
        url = f"https://huggingface.co/{REPO}/resolve/{REVISION}/{name}?download=true"
        subprocess.run(
            [
                "curl",
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--retry",
                "3",
                "--retry-all-errors",
                "--max-time",
                "180",
                "--output",
                str(partial),
                url,
            ],
            check=True,
        )
        if sha256(partial) != expected:
            raise RuntimeError(f"Checksum mismatch: {name}")
        partial.replace(target)
    print(f"Verified encoder and tokenizer: {DEST}")


if __name__ == "__main__":
    download()
