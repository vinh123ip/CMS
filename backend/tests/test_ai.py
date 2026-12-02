from threading import Thread
from urllib.error import HTTPError

import pytest
from werkzeug.serving import make_server

from ai.service import gemini
from ai.service.app import create_app as ai_app
from ai.service.retrieval import Index
from backend.app.integrations import assistant


@pytest.fixture(scope="module")
def local_index(tmp_path_factory):
    index = Index(tmp_path_factory.mktemp("qdrant"))
    assert index.ingest() == 5
    yield index
    index.client.close()


@pytest.fixture
def quota_service(app, monkeypatch, local_index):
    def quota(request, timeout):
        raise HTTPError(request.full_url, 429, "quota", {}, None)

    monkeypatch.setenv("GEMINI_API_KEY", "quota-fixture")
    monkeypatch.setattr(gemini, "urlopen", quota)
    service = ai_app(index=local_index)
    server = make_server("127.0.0.1", 0, service)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setitem(
        app.config, "AI_SERVICE_URL", f"http://127.0.0.1:{server.server_port}"
    )
    try:
        yield service
    finally:
        server.shutdown()
        thread.join()
        server.server_close()


def ask(client, tokens, role, feature, question):
    return client.post(
        "/api/v1/ai/query",
        json={"feature": feature, "question": question},
        headers=tokens[role],
    )


def test_quota_returns_authorized_source(app, client, tokens, quota_service):
    response = ask(
        client, tokens, "staff", "knowledge_assistant", "Mất mạng lúc bán thì làm gì?"
    )
    assert response.status_code == 200 and response.json["status"] == "source_only"
    cited = response.json["citations"][0]
    assert (
        cited["document_id"] == "pos-offline"
        and cited["excerpt"] == response.json["answer"]
    )
    assert response.json["model_version"] is None
    assert (
        client.get(
            "/api/v1/ai/sources",
            query_string={"chunk_id": cited["chunk_id"]},
            headers=tokens["staff"],
        ).json
        == cited
    )
    app.extensions["validators"]["Answer"].validate(response.json)
    assert quota_service.test_client().post("/internal/sop", json={}).status_code == 403


def test_no_evidence_and_source_acl(client, tokens, quota_service, local_index):
    result = ask(
        client, tokens, "staff", "knowledge_assistant", "Thủ đô nước Pháp là gì?"
    )
    assert result.json["status"] == "no_evidence" and result.json["citations"] == []
    assert local_index.retrieve("Mất mạng lúc bán thì làm gì?", 2, "staff") is None
    private = {"chunk_id": "stock-count:1.0:01"}
    assert (
        client.get(
            "/api/v1/ai/sources", query_string=private, headers=tokens["staff"]
        ).status_code
        == 404
    )
    assert (
        client.get(
            "/api/v1/ai/sources", query_string=private, headers=tokens["manager"]
        ).status_code
        == 200
    )


def test_management_matches_report_under_quota(client, tokens, quota_service):
    result = ask(
        client,
        tokens,
        "manager",
        "management_assistant",
        "Doanh thu hôm nay bao nhiêu?",
    )
    assert result.json["status"] == "source_only"
    assert (
        result.json["report"]
        == client.get("/api/v1/reports/sales", headers=tokens["manager"]).json
    )
    assert result.json["data_as_of"] and result.json["model_version"] is None


def test_management_policy_before_tool(client, tokens, monkeypatch):
    def forbidden(*args):
        pytest.fail("Policy must run before provider or report query")

    monkeypatch.setattr(assistant, "call_ai", forbidden)
    monkeypatch.setattr(assistant, "daily_sales", forbidden)
    assert (
        ask(
            client, tokens, "staff", "management_assistant", "Doanh thu hôm nay?"
        ).status_code
        == 403
    )
    for q in (
        "Doanh thu bao nhiêu?",
        "Doanh thu hôm nay và hôm qua?",
        "Doanh thu tháng này?",
    ):
        assert (
            ask(client, tokens, "manager", "management_assistant", q).json["status"]
            == "clarification_required"
        )
    result = client.post(
        "/api/v1/ai/query",
        json={
            "question": "Doanh thu hôm nay?",
            "feature": "management_assistant",
            "branch_id": 2,
        },
        headers=tokens["manager"],
    )
    assert result.status_code == 422


def test_management_weekly_sales_and_endpoint(client, tokens, quota_service):
    weekly_api = client.get("/api/v1/reports/sales/weekly", headers=tokens["manager"])
    assert weekly_api.status_code == 200
    assert len(weekly_api.json["days"]) == 7

    res = ask(
        client,
        tokens,
        "manager",
        "management_assistant",
        "Doanh thu 7 ngày qua bao nhiêu?",
    )
    assert res.status_code == 200
    assert res.json["status"] == "source_only"
    assert res.json["report"]["paid_orders"] == weekly_api.json["paid_orders"]
    assert res.json["report"]["revenue_vnd"] == weekly_api.json["revenue_vnd"]
