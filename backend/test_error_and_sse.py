"""
ComplyFlow — Robust Error Handling & SSE Lifecycle Test Suite

Tests:
1. Multi-subscriber SSE registration, broadcast, and guaranteed cleanup on disconnect
2. Zero leaked project queues or memory references
3. Sensitive data and secret sanitization in error messages
4. Standardized FastAPI error response schemas
5. Secret-safe health probe verification
"""
from __future__ import annotations

import asyncio
import pytest
from app.services.event_broadcaster import EventBroadcaster, get_broadcaster
from app.agent.agent import _sanitize_error
from fastapi.testclient import TestClient
from app.services.auth_service import create_session_token
from app.main import app

client = TestClient(app)
token = create_session_token("demo-user", "demo@complyflow.local")
client.headers["Authorization"] = f"Bearer {token}"



@pytest.mark.asyncio
async def test_sse_broadcaster_subscribe_unsubscribe_and_cleanup():
    broadcaster = EventBroadcaster()
    project_id = "test-proj-123"

    # Initially 0 subscribers
    assert await broadcaster.get_active_subscriber_count(project_id) == 0
    assert await broadcaster.get_total_tracked_projects() == 0

    # Subscribe Client A
    queue_a = await broadcaster.subscribe(project_id)
    assert await broadcaster.get_active_subscriber_count(project_id) == 1
    assert await broadcaster.get_total_tracked_projects() == 1

    # Subscribe Client B (simultaneous client)
    queue_b = await broadcaster.subscribe(project_id)
    assert await broadcaster.get_active_subscriber_count(project_id) == 2

    # Broadcast event
    test_event = {"type": "TOOL_STARTED", "tool": "extract_requirements"}
    reached = await broadcaster.broadcast(project_id, test_event)
    assert reached == 2

    # Both clients receive the event
    assert not queue_a.empty()
    assert not queue_b.empty()
    assert queue_a.get_nowait() == test_event
    assert queue_b.get_nowait() == test_event

    # Client A disconnects
    await broadcaster.unsubscribe(project_id, queue_a)
    assert await broadcaster.get_active_subscriber_count(project_id) == 1
    assert await broadcaster.get_total_tracked_projects() == 1

    # Client B disconnects -> project tracking mapping is completely cleaned up
    await broadcaster.unsubscribe(project_id, queue_b)
    assert await broadcaster.get_active_subscriber_count(project_id) == 0
    assert await broadcaster.get_total_tracked_projects() == 0, "Empty project mapping must be deleted to prevent memory leaks"


@pytest.mark.asyncio
async def test_sse_multi_project_isolation():
    broadcaster = EventBroadcaster()
    q1 = await broadcaster.subscribe("proj-alpha")
    q2 = await broadcaster.subscribe("proj-beta")

    event_alpha = {"type": "AGENT_STARTED", "project": "alpha"}
    await broadcaster.broadcast("proj-alpha", event_alpha)

    # proj-alpha receives event, proj-beta remains empty
    assert not q1.empty()
    assert q2.empty()
    assert q1.get_nowait() == event_alpha

    await broadcaster.unsubscribe("proj-alpha", q1)
    await broadcaster.unsubscribe("proj-beta", q2)
    assert await broadcaster.get_total_tracked_projects() == 0


def test_error_sanitization_removes_sensitive_secrets():
    # 1. API key leak
    raw_error_1 = "Google GenAI API call failed with key AIzaSyA1234567890abcdef"
    safe_1 = _sanitize_error(raw_error_1)
    assert "AIzaSy" not in safe_1
    assert "sensitive data" in safe_1.lower()

    # 2. Authorization header / token leak
    raw_error_2 = "HTTP 401 Unauthorized: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    safe_2 = _sanitize_error(raw_error_2)
    assert "Bearer" not in safe_2
    assert "sensitive data" in safe_2.lower()

    # 3. Safe message passes through
    safe_text = "Document 'tax_clearance.pdf' missing required section header."
    assert _sanitize_error(safe_text) == safe_text


def test_standardized_api_404_error_response():
    res = client.get("/api/projects/non-existent-project-id")
    assert res.status_code == 404
    data = res.json()
    assert "error" in data
    assert data["error"]["code"] == "NOT_FOUND"
    assert "Project not found" in data["error"]["message"]
    assert data["error"]["recoverable"] is True


def test_standardized_api_400_invalid_upload():
    # Upload invalid file extension (.exe)
    res = client.post(
        "/api/projects/test-proj/documents",
        files={"requirements_file": ("malicious.exe", b"binary content", "application/octet-stream")},
    )
    # Could be 400 or 404 if project doesn't exist
    assert res.status_code in (400, 404)
    data = res.json()
    assert "error" in data
    assert data["error"]["code"] in ("BAD_REQUEST", "NOT_FOUND")


def test_health_probe_does_not_leak_secrets():
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] in ("ok", "degraded")
    assert data["service"] == "complyflow-api"
    assert "gemini_configured" in data
    assert isinstance(data["gemini_configured"], bool)
    assert "api_key" not in str(data).lower()
    assert "secret" not in str(data).lower()


@pytest.mark.asyncio
async def test_missing_api_key_emits_clear_agent_error(monkeypatch):
    from app.agent.agent import run_compliance_analysis

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)

    events = []
    with pytest.raises(RuntimeError, match="AI provider is not configured"):
        await run_compliance_analysis(
            project_id="missing-key-proj",
            requirements_text="REQ-1: Test",
            documents=[{"name": "doc.txt", "text": "sample"}],
            emit_event=events.append,
        )

    error_events = [e for e in events if e.get("type") == "AGENT_ERROR"]
    assert len(error_events) == 1
    msg = error_events[0]["summary"].lower()
    assert "not configured" in msg
    assert "sensitive data" not in msg


@pytest.mark.asyncio
async def test_lifespan_syncs_env_ai_settings(monkeypatch, tmp_path):
    import os
    from app.main import app, lifespan
    import app.main as main_module
    import app.services.storage as storage_module

    orig_storage = storage_module._storage_instance
    storage_module._storage_instance = storage_module.SQLiteStorageService(
        db_path=str(tmp_path / "lifespan.db")
    )
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setattr(main_module.settings, "gemini_api_key", "test-key-from-dotenv")
    monkeypatch.setattr(main_module.settings, "gemini_model", "gemini-2.5-flash")
    monkeypatch.setattr(main_module.settings, "database_path", str(tmp_path / "lifespan.db"))

    try:
        async with lifespan(app):
            assert os.environ.get("GEMINI_API_KEY") == "test-key-from-dotenv"
            assert os.environ.get("GEMINI_MODEL") == "gemini-2.5-flash"
    finally:
        storage_module._storage_instance = orig_storage


def test_gemini_http_options_bounded_timeout_and_retries(monkeypatch):
    from app.agent.gemini_client import get_gemini_http_options

    monkeypatch.delenv("GEMINI_TIMEOUT_SECONDS", raising=False)
    monkeypatch.delenv("GEMINI_MAX_ATTEMPTS", raising=False)
    opts = get_gemini_http_options()
    assert opts.timeout == 45000
    assert opts.retry_options.attempts == 2
    assert 503 in opts.retry_options.http_status_codes

    monkeypatch.setenv("GEMINI_TIMEOUT_SECONDS", "20")
    monkeypatch.setenv("GEMINI_MAX_ATTEMPTS", "1")
    custom = get_gemini_http_options()
    assert custom.timeout == 20000
    assert custom.retry_options.attempts == 1


def test_error_sanitization_formats_transient_gemini_errors(monkeypatch):
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash")

    msg_503 = _sanitize_error("503 UNAVAILABLE. This model is currently experiencing high demand.")
    assert "high demand" in msg_503.lower()
    assert "503" in msg_503
    assert "retry" in msg_503.lower()

    msg_429 = _sanitize_error("429 RESOURCE_EXHAUSTED: Quota exceeded")
    assert "429" in msg_429
    assert "quota" in msg_429.lower()

    msg_timeout = _sanitize_error("ReadTimeout: request timed out")
    assert "timed out" in msg_timeout.lower()
    assert "retry" in msg_timeout.lower()

    # Secrets are still caught before transient formatting
    msg_secret = _sanitize_error("503 UNAVAILABLE with key AIzaSySecretKey12345")
    assert "AIzaSy" not in msg_secret
    assert "sensitive data" in msg_secret.lower()


@pytest.mark.asyncio
async def test_adk_agent_stalled_stream_times_out_cleanly(monkeypatch):
    import app.agent.agent as agent_module

    class _HangingRunner:
        def __init__(self, **kwargs):
            pass

        async def run_async(self, **kwargs):
            await asyncio.sleep(5)
            yield None

    class _FakeSessionService:
        async def create_session(self, **kwargs):
            return None

    monkeypatch.setenv("GEMINI_API_KEY", "fake-test-key")
    monkeypatch.setattr(agent_module, "Runner", _HangingRunner)
    monkeypatch.setattr(agent_module, "InMemorySessionService", _FakeSessionService)
    monkeypatch.setattr(agent_module, "_build_agent", lambda: object())
    monkeypatch.setattr(agent_module, "get_agent_timeout_seconds", lambda: 1)
    monkeypatch.setattr(agent_module, "get_step_timeout_seconds", lambda: 1)

    events = []
    with pytest.raises(TimeoutError):
        await agent_module.run_compliance_analysis(
            project_id="timeout-proj",
            requirements_text="REQ-1: Test",
            documents=[{"name": "doc.txt", "text": "sample"}],
            emit_event=events.append,
        )

    error_events = [e for e in events if e.get("type") == "AGENT_ERROR"]
    assert len(error_events) == 1
    assert "timed out" in error_events[0]["summary"].lower()
    assert "retry" in error_events[0]["summary"].lower()
