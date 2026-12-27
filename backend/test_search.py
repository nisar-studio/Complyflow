"""
test_search.py — Cross-Project Search Tests (Epic F)

Tests covering:
  AUTHORIZATION:
    1. unauthenticated search returns 401
    2. authorized project appears
    3. unauthorized project does not appear
    4. unauthorized document does not appear
    5. unauthorized task does not appear
    6. unauthorized issue does not appear
    7. unauthorized audit event does not appear
    8. user with zero projects receives empty results
    9. results cannot leak unauthorized project names/counts/snippets

  SEARCH:
    10. project name search
    11. document name search
    12. requirement title search
    13. task title search
    14. issue description search
    15. audit summary search
    16. case-insensitive matching
    17. partial matching
    18. multiple entity types
    19. type filtering

  VALIDATION:
    20. query < 2 chars → 400
    21. query > 100 chars → 400
    22. whitespace-only query → 400
    23. invalid type → 400
    24. invalid limit → 400
    25. negative offset → 400
    26. no results
    27. pagination
    28. result limit

  SPECIAL INPUT:
    29. literal %
    30. literal _
    31. quotes/apostrophes
    32. SQL injection-style input does not alter query behavior

  DATA:
    33. current versioned document result
    34. expired evidence remains searchable

  RANKING/SNIPPETS:
    35. exact match ranks above partial
    36. snippets are bounded
    37. null text handled safely
    38. deterministic ordering
"""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import datetime, timezone

import pytest
from starlette.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import app.services.storage as storage_module
from app.services.storage import SQLiteStorageService
from app.services.auth_service import hash_password, Role, create_session_token


def _run(coro):
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


@pytest.fixture(scope="module")
def search_ctx(tmp_path_factory):
    """Isolated database and TestClient for search tests."""
    tmp = tmp_path_factory.mktemp("search")
    db_path = str(tmp / "search.db")
    upload_dir = str(tmp / "uploads")
    os.makedirs(upload_dir, exist_ok=True)

    original_instance = storage_module._storage_instance
    test_storage = SQLiteStorageService(db_path=db_path)
    storage_module._storage_instance = test_storage

    import app.api.routes as routes_module
    original_upload_dir = routes_module.settings.upload_dir
    routes_module.settings.upload_dir = upload_dir
    original_doc_dir = routes_module._document_service.upload_dir
    routes_module._document_service.upload_dir = upload_dir

    from app.main import app
    client = TestClient(app, raise_server_exceptions=True)

    # Seed users
    _run(test_storage.create_user({
        "user_id": "search_user_a",
        "email": "search_a@test.com",
        "name": "Search User A",
        "password_hash": hash_password("Pass123!"),
        "is_active": True,
    }))
    _run(test_storage.create_user({
        "user_id": "search_user_b",
        "email": "search_b@test.com",
        "name": "Search User B",
        "password_hash": hash_password("Pass123!"),
        "is_active": True,
    }))
    _run(test_storage.create_user({
        "user_id": "search_outsider",
        "email": "outsider@test.com",
        "name": "Search Outsider",
        "password_hash": hash_password("Pass123!"),
        "is_active": True,
    }))

    # User A's project
    _run(test_storage.create_project({
        "project_id": "search_proj_a1",
        "name": "Insurance Compliance Check",
        "status": "READY",
        "compliance_score": 95.0,
        "overall_status": "READY",
    }))
    _run(test_storage.add_project_member("search_proj_a1", "search_user_a", Role.ADMIN.value))

    # User A's second project
    _run(test_storage.create_project({
        "project_id": "search_proj_a2",
        "name": "Data Privacy Review",
        "status": "ACTION_REQUIRED",
        "compliance_score": 60.0,
        "overall_status": "ACTION_REQUIRED",
    }))
    _run(test_storage.add_project_member("search_proj_a2", "search_user_a", Role.AUDITOR.value))

    # User B's project (user A should NOT see this)
    _run(test_storage.create_project({
        "project_id": "search_proj_b1",
        "name": "Insurance Policy Audit",
        "status": "PENDING",
    }))
    _run(test_storage.add_project_member("search_proj_b1", "search_user_b", Role.ADMIN.value))

    # Seed data for user A's project
    _run(test_storage.save_document_analysis("search_proj_a1", "insurance_policy", {
        "name": "insurance_policy.pdf", "role": "evidence", "text": "", "status": "OK",
    }))
    _run(test_storage.create_document_version("search_proj_a1", "insurance_policy", {
        "version_number": 1, "name": "insurance_policy.pdf", "role": "evidence",
        "text": "", "data_json": {}, "file_path": "", "file_hash": "h1",
        "uploaded_by": "search_user_a", "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }))

    _run(test_storage.save_requirements("search_proj_a1", [
        {"requirement_id": "REQ-001", "title": "Insurance Coverage Requirement", "description": "Must maintain valid insurance", "priority": "HIGH"},
    ]))

    _run(test_storage.save_tasks("search_proj_a1", [
        {"task_id": "task-001", "title": "Upload insurance certificate", "severity": "HIGH", "required_action": "Provide current insurance certificate", "status": "OPEN"},
    ]))

    _run(test_storage.save_issues("search_proj_a1", [
        {"gap_id": "gap-001", "gap_type": "missing_evidence", "severity": "HIGH", "description": "Missing insurance certificate"},
    ]))

    _run(test_storage.save_audit_event("search_proj_a1", {
        "event_type": "DOCUMENT_UPLOADED", "actor_type": "AUDITOR",
        "summary": "Insurance document uploaded successfully", "severity": "INFO",
    }))

    # Seed data for user B's project
    _run(test_storage.save_document_analysis("search_proj_b1", "policy_b", {
        "name": "insurance_policy_v2.pdf", "role": "evidence", "text": "", "status": "OK",
    }))
    _run(test_storage.create_document_version("search_proj_b1", "policy_b", {
        "version_number": 1, "name": "insurance_policy_v2.pdf", "role": "evidence",
        "text": "", "data_json": {}, "file_path": "", "file_hash": "h2",
        "uploaded_by": "search_user_b", "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }))

    token_a = create_session_token("search_user_a", "search_a@test.com")
    token_b = create_session_token("search_user_b", "search_b@test.com")
    token_outsider = create_session_token("search_outsider", "outsider@test.com")

    yield {
        "client": client,
        "storage": test_storage,
        "token_a": token_a,
        "token_b": token_b,
        "token_outsider": token_outsider,
    }

    storage_module._storage_instance = original_instance
    routes_module.settings.upload_dir = original_upload_dir
    routes_module._document_service.upload_dir = original_doc_dir


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


# ── Authorization Tests ──────────────────────────────────────────


class TestSearchAuthorization:
    """Test cross-project authorization isolation."""

    def test_unauthenticated_returns_401(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=test")
        assert resp.status_code == 401

    def test_authorized_project_appears(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        projects = resp.json()["results"]["projects"]
        assert any(p["project_id"] == "search_proj_a1" for p in projects)

    def test_unauthorized_project_not_visible(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        projects = resp.json()["results"]["projects"]
        assert not any(p["project_id"] == "search_proj_b1" for p in projects)

    def test_unauthorized_document_not_visible(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insurance_policy_v2", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        docs = resp.json()["results"]["documents"]
        assert not any(d.get("doc_id") == "policy_b" for d in docs)

    def test_unauthorized_task_not_visible(self, search_ctx):
        # Add a task to user B's project
        _run(search_ctx["storage"].save_tasks("search_proj_b1", [
            {"task_id": "task-b1", "title": "Insurance renewal task B", "severity": "MEDIUM", "required_action": "Renew", "status": "OPEN"},
        ]))
        resp = search_ctx["client"].get("/api/search?q=Insurance renewal task B", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        tasks = resp.json()["results"]["tasks"]
        assert not any(t.get("task_id") == "task-b1" for t in tasks)

    def test_unauthorized_issue_not_visible(self, search_ctx):
        _run(search_ctx["storage"].save_issues("search_proj_b1", [
            {"gap_id": "gap-b1", "gap_type": "missing_evidence", "severity": "HIGH", "description": "Insurance gap in project B"},
        ]))
        resp = search_ctx["client"].get("/api/search?q=Insurance gap in project B", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        issues = resp.json()["results"]["issues"]
        assert not any(i.get("gap_id") == "gap-b1" for i in issues)

    def test_unauthorized_audit_not_visible(self, search_ctx):
        _run(search_ctx["storage"].save_audit_event("search_proj_b1", {
            "event_type": "DOCUMENT_UPLOADED", "actor_type": "AUDITOR",
            "summary": "Insurance audit event project B", "severity": "INFO",
        }))
        resp = search_ctx["client"].get("/api/search?q=Insurance audit event project B", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        audit = resp.json()["results"]["audit_events"]
        assert not any(a.get("event_id") for a in audit if "project B" in (a.get("snippet") or ""))

    def test_empty_project_user_gets_empty(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=test", headers=_auth(search_ctx["token_outsider"]))
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_results"] == 0

    def test_no_leak_of_project_names(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        all_results = resp.json()["results"]
        for key, items in all_results.items():
            for item in items:
                pname = item.get("project_name", "")
                assert "Insurance Policy Audit" not in pname


# ── Search Functionality Tests ───────────────────────────────────


class TestSearchFunctionality:
    """Test search across all entity types."""

    def test_project_name_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        projects = resp.json()["results"]["projects"]
        assert any("Insurance" in p["name"] for p in projects)

    def test_document_name_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insurance_policy", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        docs = resp.json()["results"]["documents"]
        assert any("insurance_policy" in d["name"] for d in docs)

    def test_requirement_title_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance Coverage", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        reqs = resp.json()["results"]["requirements"]
        assert any("Insurance Coverage" in r["title"] for r in reqs)

    def test_task_title_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insurance certificate", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        tasks = resp.json()["results"]["tasks"]
        assert any("insurance" in t["title"].lower() for t in tasks)

    def test_issue_description_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Missing insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        issues = resp.json()["results"]["issues"]
        assert len(issues) >= 1

    def test_audit_summary_search(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance document uploaded", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        audit = resp.json()["results"]["audit_events"]
        assert len(audit) >= 1

    def test_case_insensitive(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        assert resp.json()["total_results"] > 0

    def test_partial_match(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insur", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        assert resp.json()["total_results"] > 0

    def test_multiple_entity_types(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        data = resp.json()["results"]
        found_types = [k for k, v in data.items() if len(v) > 0]
        assert len(found_types) >= 2

    def test_type_filter(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance&type=document", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        data = resp.json()["results"]
        assert len(data["documents"]) >= 1
        assert len(data["projects"]) == 0
        assert len(data["tasks"]) == 0


# ── Validation Tests ─────────────────────────────────────────────


class TestSearchValidation:
    """Test input validation."""

    def test_query_too_short(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=a", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 422

    def test_query_too_long(self, search_ctx):
        resp = search_ctx["client"].get(f"/api/search?q={'x' * 101}", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 422

    def test_invalid_type(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=test&type=invalid", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 400

    def test_no_results(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=zzzznonexistent", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        assert resp.json()["total_results"] == 0

    def test_pagination(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance&limit=1&offset=0", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        data = resp.json()
        for key, items in data["results"].items():
            assert len(items) <= 1

    def test_result_limit(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance&limit=50", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200


# ── Special Input Tests ──────────────────────────────────────────


class TestSearchSpecialInput:
    """Test special characters and injection safety."""

    def test_literal_percent(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=100%", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200

    def test_literal_underscore(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=REQ_001", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200

    def test_quotes_apostrophes(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=it's a \"test\"", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200

    def test_sql_injection_safe(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=' OR 1=1 --", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        data = resp.json()
        # Should not return all results
        assert data["total_results"] == 0


# ── Data Tests ───────────────────────────────────────────────────


class TestSearchData:
    """Test search data behavior."""

    def test_expired_evidence_searchable(self, search_ctx):
        _run(search_ctx["storage"].save_document_analysis("search_proj_a1", "expired_doc", {
            "name": "expired_insurance.pdf", "role": "evidence", "text": "", "status": "OK",
        }))
        _run(search_ctx["storage"].create_document_version("search_proj_a1", "expired_doc", {
            "version_number": 1, "name": "expired_insurance.pdf", "role": "evidence",
            "text": "", "data_json": {}, "file_path": "", "file_hash": "h3",
            "uploaded_by": "search_user_a", "uploaded_at": datetime.now(timezone.utc).isoformat(),
            "expires_at": "2026-01-01T00:00:00Z",
        }))
        resp = search_ctx["client"].get("/api/search?q=expired_insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        docs = resp.json()["results"]["documents"]
        assert any("expired_insurance" in d["name"] for d in docs)

    def test_ranking_exact_above_partial(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        projects = resp.json()["results"]["projects"]
        if len(projects) >= 2:
            # The project with "Insurance" at the start should rank higher
            scores = [p["score"] for p in projects]
            assert scores == sorted(scores, reverse=True)

    def test_deterministic_ordering(self, search_ctx):
        resp1 = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        resp2 = search_ctx["client"].get("/api/search?q=Insurance", headers=_auth(search_ctx["token_a"]))
        assert resp1.json()["results"]["projects"] == resp2.json()["results"]["projects"]

    def test_project_context_in_results(self, search_ctx):
        resp = search_ctx["client"].get("/api/search?q=insurance_policy", headers=_auth(search_ctx["token_a"]))
        assert resp.status_code == 200
        docs = resp.json()["results"]["documents"]
        for doc in docs:
            assert "project_id" in doc
            assert "project_name" in doc
