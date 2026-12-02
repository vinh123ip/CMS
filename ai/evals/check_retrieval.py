import json
from pathlib import Path

from ai.service.retrieval import Index


def main():
    index = Index()
    failed = 0
    try:
        cases = json.loads(
            Path(__file__).with_name("questions.json").read_text(encoding="utf8")
        )
        for case in cases:
            chunk = index.retrieve(case["question"], 1, case["role"])
            found = chunk["document_id"] if chunk else None
            print(f"{case['question']} => {found}")
            failed += found != case["expected"]
    finally:
        index.client.close()
    if failed:
        raise SystemExit(f"{failed} retrieval mismatches")


if __name__ == "__main__":
    main()
