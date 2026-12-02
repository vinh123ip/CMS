from ai.ingest.download_embedding import download
from ai.service.retrieval import COLLECTION, Index


def main():
    download()
    index = Index()
    try:
        print(f"{index.ingest()} approved chunks indexed in {COLLECTION}")
    finally:
        index.client.close()


if __name__ == "__main__":
    main()
