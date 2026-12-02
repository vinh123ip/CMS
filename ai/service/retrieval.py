import threading
from uuid import NAMESPACE_URL, uuid5

import numpy as np
import onnxruntime as ort
from qdrant_client import QdrantClient, models
from tokenizers import Tokenizer

from ai.ingest.download_embedding import DEST, REVISION
from ai.sources import ROOT, accessible, approved_sources, registry_version

COLLECTION = f"sop_{REVISION[:8]}_{registry_version()}"
INDEX = ROOT / ".runtime/qdrant"


class Encoder:
    def __init__(self):
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.model = ort.InferenceSession(
            str(DEST / "onnx/model_quantized.onnx"),
            options,
            providers=["CPUExecutionProvider"],
        )
        self.tokenizer = Tokenizer.from_file(str(DEST / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=128)

    def encode(self, text):
        encoded = self.tokenizer.encode(text)
        arrays = {
            "input_ids": encoded.ids,
            "attention_mask": encoded.attention_mask,
            "token_type_ids": encoded.type_ids,
        }
        inputs = {
            i.name: np.asarray([arrays[i.name]], dtype=np.int64)
            for i in self.model.get_inputs()
        }
        sequence = self.model.run(None, inputs)[0][0]
        vector = np.average(sequence, axis=0, weights=encoded.attention_mask)
        return (vector / np.linalg.norm(vector)).tolist()


class Index:
    def __init__(self, path=INDEX):
        self.encoder = Encoder()
        self.client = QdrantClient(path=str(path), force_disable_check_same_thread=True)
        self.lock = threading.Lock()

    def ingest(self):
        if not self.client.collection_exists(COLLECTION):
            self.client.create_collection(
                COLLECTION,
                vectors_config=models.VectorParams(
                    size=384, distance=models.Distance.COSINE
                ),
            )
        points = []
        for chunk in approved_sources().values():
            payload = {
                k: chunk[k]
                for k in ("branch_id", "roles", "chunk_id", "version", "approved")
            }
            vector = self.encoder.encode(chunk["question"] + " " + chunk["title"])
            points.append(
                models.PointStruct(
                    id=str(uuid5(NAMESPACE_URL, chunk["chunk_id"])),
                    vector=vector,
                    payload=payload,
                )
            )
        self.client.upsert(COLLECTION, points, wait=True)
        return len(points)

    def retrieve(self, question, branch, role):
        must = [
            models.FieldCondition(key=key, match=models.MatchValue(value=value))
            for key, value in (
                ("branch_id", branch),
                ("roles", role),
                ("approved", True),
            )
        ]
        with self.lock:
            hits = self.client.query_points(
                COLLECTION,
                query=self.encoder.encode(question),
                query_filter=models.Filter(must=must),
                score_threshold=0.48,
                limit=1,
            ).points
        if not hits:
            return None
        payload = hits[0].payload
        chunk = approved_sources().get(payload["chunk_id"])
        if accessible(chunk, branch, role) and chunk["version"] == payload["version"]:
            return chunk
        return None
