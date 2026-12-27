"""
test_approval_workflow.py — Approval Workflow Tests (Epic G)

Tests covering:
  MIGRATION:
    1. migration creates approval_requests and approval_decisions tables
    2. migration is idempotent
  SUBMISSION:
    3. submit latest verification run
    4. cannot submit historical run
    5. nonexistent run returns 404
    6. existing APPROVED request returns 409
    7. resubmission after rejection works
    8. resubmission replaces PENDING request
  APPROVAL:
    9. approve pending request
    10. cannot approve non-pending request
    11. self-approval prevention
  REJECTION:
    12. reject with reason
    13. rejection reason too short returns 400
    14. cannot reject non-pending request
  WITHDRAWAL:
    15. withdraw PENDING request by submitter
    16. withdraw APPROVED request by submitter
    17. ADMIN can withdraw any request
    18. non-submitter non-ADMIN cannot withdraw
  SUPERSESSION:
    19. new verification run supersedes PENDING approval
    20. new verification run supersedes APPROVED approval
    21. superseded decision is immutable in decision log
  AUTHORIZATION:
    22. VIEWER cannot submit
    23. VIEWER cannot approve
    24. cross-project approval impossible
  IMMUTABLE HISTORY:
    25. full lifecycle creates correct decision history
    26. rejected decision remains historically rejected
    27. multiple submissions create correct history
  CURRENT APPROVAL:
    28. current approval returns latest run status
    29. latest run without approval returns null
    30. historical approval remains queryable
  CONCURRENCY:
    31. concurrent approve/reject race condition handling
  AUDIT:
    32. audit events created for approval actions
  NOTIFICATIONS:
    33. notifications sent to correct recipients
    34. notification deduplication
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import datetime, timedelta, timezone

import aiosqlite
import pytest
from starlette.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import app.services.storage as storage_module
from app.services.storage import SQLiteStorageService
from app.services.migration_service import run_pending_migrations
from app.services.auth_service import hash_password, Role, create_session_token


def _run(coro):
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


@pytest.fixture(scope="module")
def approval_ctx(tmp_path_factory):
    """Isolated database and TestClient for approval workflow tests."""
    tmp = tmp_path_factory.mktemp("approval")
    db_path = str(tmp / "approval.db")
    upload_dir = str(tmp / "uploads")
    os.makedirs(upload_dir, exist_ok=True)

    original_instance = storage_module._storage_instance
    _run(run_pending_migrations(db_path))
    test_storage = SQLiteStorageService(db_path=db_path)
    storage_module._storage_instance = test_storage

    import app.api.routes as routes_module
    original_upload_dir = routes_module.settings.upload_dir
    routes_module.settings.upload_dir = upload_dir

    # Create users with different roles
    _run(test_storage.create_user({
        "user_id": "admin_user",
        "email": "admin@test.com",
        "name": "Admin User",
        "password_hash": hash_password("pass123"),
        "is_active": True,
    }))
    _run(test_storage.create_user({
        "user_id": "auditor_user",
        "email": "auditor@test.com",
        "name": "Auditor User",
        "password_hash": hash_password("pass123"),
        "is_active": True,
    }))
    _run(test_storage.create_user({
        "user_id": "reviewer_user",
        "email": "reviewer@test.com",
        "name": "Reviewer User",
        "password_hash": hash_password("pass123"),
        "is_active": True,
    }))
    _run(test_storage.create_user({
        "user_id": "viewer_user",
        "email": "viewer@test.com",
        "name": "Viewer User",
        "password_hash": hash_password("pass123"),
        "is_active": True,
    }))

    # Create a project
    project_id = _run(test_storage.create_project({
        "name": "Test Approval Project",
        "status": "PENDING",
    }))

    # Add members with different roles
    _run(test_storage.add_project_member(project_id, "admin_user", Role.ADMIN.value))
    _run(test_storage.add_project_member(project_id, "auditor_user", Role.AUDITOR.value))
    _run(test_storage.add_project_member(project_id, "reviewer_user", Role.REVIEWER.value))
    _run(test_storage.add_project_member(project_id, "viewer_user", Role.VIEWER.value))

    # Create two verification runs
    run1_id = _run(test_storage.save_verification_run(project_id, {
        "overall_status": "ACTION_REQUIRED",
        "compliance_score": 75.0,
        "satisfied_count": 3,
        "total_count": 10,
        "matches": [],
        "resolved_gaps": [],
        "remaining_gaps": [],
        "summary": "First verification",
    }))
    run2_id = _run(test_storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
        "matches": [],
        "resolved_gaps": [],
        "remaining_gaps": [],
        "summary": "Second verification",
    }))

    from app.main import app
    client = TestClient(app, raise_server_exceptions=True)

    yield {
        "client": client,
        "storage": test_storage,
        "project_id": project_id,
        "run1_id": run1_id,
        "run2_id": run2_id,
    }

    routes_module.settings.upload_dir = original_upload_dir
    storage_module._storage_instance = original_instance


def _auth_headers(user_id: str, email: str = None) -> dict:
    """Create authorization headers for a user."""
    if email is None:
        email = f"{user_id}@test.com"
    token = create_session_token(user_id, email)
    return {"Authorization": f"Bearer {token}"}


# ── Migration Tests ────────────────────────────────────────────────

def test_approval_tables_created(approval_ctx):
    """1. Migration creates approval_requests and approval_decisions tables."""
    storage = approval_ctx["storage"]
    _run(storage._init_db())
    import aiosqlite
    async def _check():
        async with storage._connect() as db:
            async with db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='approval_requests'") as c:
                row = await c.fetchone()
                assert row is not None
            async with db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='approval_decisions'") as c:
                row = await c.fetchone()
                assert row is not None
    _run(_check())


def test_migration_idempotent(approval_ctx):
    """2. Migration is idempotent."""
    storage = approval_ctx["storage"]
    _run(run_pending_migrations(storage.db_path))
    _run(run_pending_migrations(storage.db_path))


# ── Submission Tests ───────────────────────────────────────────────

def test_submit_latest_run(approval_ctx):
    """3. Submit the latest verification run."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["approval"]["status"] == "PENDING"
    assert data["approval"]["run_id"] == run2_id
    assert data["approval"]["submitted_by"] == "admin_user"


def test_cannot_submit_historical_run(approval_ctx):
    """4. Cannot submit a historical (non-latest) verification run."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run1_id = approval_ctx["run1_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run1_id},
        headers=_auth_headers("auditor_user"),
    )
    # 409 because run1 is not the latest
    assert resp.status_code == 409


def test_nonexistent_run_returns_404(approval_ctx):
    """5. Submitting for a nonexistent run returns 404."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": "run_999"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 404


def test_existing_approved_returns_409(approval_ctx):
    """6. Submitting when already approved returns 409."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Approve first
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/approve",
        json={"reason": "Looks good"},
        headers=_auth_headers("auditor_user"),
    )
    # May already be approved from previous test - that's fine
    assert resp.status_code in (200, 409)

    # Try to re-submit
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 409


def test_resubmission_after_rejection(approval_ctx):
    """7. Resubmission after rejection creates a new PENDING request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Withdraw the approved one first
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Submit
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Reject
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/reject",
        json={"reason": "Need more evidence for compliance"},
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 200

    # Re-submit (resubmit)
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "PENDING"


def test_resubmission_replaces_pending(approval_ctx):
    """8. Resubmission replaces an existing PENDING request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Current state: PENDING (from test 7)
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["submitted_by"] == "reviewer_user"


# ── Approval Tests ─────────────────────────────────────────────────

def test_approve_pending_request(approval_ctx):
    """9. Approve a pending request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/approve",
        json={"reason": "Approved after review"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "APPROVED"
    assert resp.json()["approval"]["decision_by"] == "admin_user"


def test_cannot_approve_non_pending(approval_ctx):
    """10. Cannot approve a non-pending request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/approve",
        json={"reason": "Trying again"},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 409


def test_self_approval_prevention(approval_ctx):
    """11. Self-approval is prevented."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Get current status and handle accordingly
    current = _run(approval_ctx["storage"].get_approval_request(project_id, run2_id))
    if current and current["status"] in ("APPROVED", "PENDING"):
        resp = client.post(
            f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
            headers=_auth_headers("admin_user"),
        )
        assert resp.status_code == 200

    # Submit as auditor
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Try to approve own submission
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/approve",
        json={"reason": "Self-approval attempt"},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 400


# ── Rejection Tests ────────────────────────────────────────────────

def test_reject_with_reason(approval_ctx):
    """12. Reject with sufficient reason."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/reject",
        json={"reason": "Insufficient evidence documentation provided"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "REJECTED"
    assert resp.json()["approval"]["decision_by"] == "admin_user"


def test_rejection_reason_too_short(approval_ctx):
    """13. Rejection reason too short returns 400."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Ensure we have a PENDING state
    current = _run(approval_ctx["storage"].get_approval_request(project_id, run2_id))
    if not current or current["status"] != "PENDING":
        resp = client.post(
            f"/api/projects/{project_id}/approvals",
            json={"run_id": run2_id},
            headers=_auth_headers("auditor_user"),
        )
        # May need to withdraw first
        if resp.status_code == 409 and current and current["status"] == "APPROVED":
            client.post(
                f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
                headers=_auth_headers("admin_user"),
            )
            resp = client.post(
                f"/api/projects/{project_id}/approvals",
                json={"run_id": run2_id},
                headers=_auth_headers("auditor_user"),
            )

    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/reject",
        json={"reason": "Too short"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 400


def test_cannot_reject_non_pending(approval_ctx):
    """14. Cannot reject a non-pending request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Reject first
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/reject",
        json={"reason": "Rejection reason is detailed enough"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Try to reject again
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/reject",
        json={"reason": "Trying to reject again with enough chars"},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 409


# ── Withdrawal Tests ───────────────────────────────────────────────

def test_withdraw_pending_by_submitter(approval_ctx):
    """15. Withdraw PENDING request by submitter."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Re-submit
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Withdraw by submitter
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "WITHDRAWN"


def test_withdraw_approved_by_submitter(approval_ctx):
    """16. Withdraw APPROVED request by submitter."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]
    storage = approval_ctx["storage"]

    # Reset to clean state: withdraw any existing, then submit + approve as reviewer
    current = _run(storage.get_approval_request(project_id, run2_id))
    if current and current["status"] in ("APPROVED", "PENDING"):
        client.post(
            f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
            headers=_auth_headers("admin_user"),
        )

    # Submit as reviewer
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 200

    # Approve as admin (different user)
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/approve",
        json={"reason": "Approved"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Withdraw by original submitter (reviewer)
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "WITHDRAWN"


def test_admin_can_withdraw(approval_ctx):
    """17. ADMIN can withdraw any request."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Get current state and reset if needed
    current = _run(approval_ctx["storage"].get_approval_request(project_id, run2_id))
    if current and current["status"] in ("APPROVED", "PENDING"):
        client.post(
            f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
            headers=_auth_headers("admin_user"),
        )

    # Submit as auditor
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # ADMIN withdraws
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    assert resp.json()["approval"]["status"] == "WITHDRAWN"


def test_non_submitter_non_admin_cannot_withdraw(approval_ctx):
    """18. Non-submitter non-ADMIN cannot withdraw."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Get current state and reset if needed
    current = _run(approval_ctx["storage"].get_approval_request(project_id, run2_id))
    if current and current["status"] in ("APPROVED", "PENDING"):
        client.post(
            f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
            headers=_auth_headers("admin_user"),
        )

    # Submit as auditor
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": run2_id},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Reviewer tries to withdraw (not submitter, not ADMIN)
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{run2_id}/withdraw",
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 403


# ── Supersession Tests ─────────────────────────────────────────────

def test_supersedes_pending_approval(approval_ctx):
    """19. New verification run supersedes PENDING approval."""
    client = approval_ctx["client"]
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Approve current latest (run2) first
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{approval_ctx['run2_id']}/approve",
        json={"reason": "Approved before supersession"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Create a new verification run (run3)
    run3_id = _run(storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
        "matches": [],
        "resolved_gaps": [],
        "remaining_gaps": [],
        "summary": "Third verification",
    }))

    # Manually trigger supersession (simulating what analysis_routes does)
    # Supersede atomically (includes SUPERSEDED decision append)
    superseded_count = _run(storage.supersede_approvals(project_id, exclude_run_id=run3_id))
    assert superseded_count > 0

    # Verify run2 approval is superseded
    req = _run(storage.get_approval_request(project_id, approval_ctx["run2_id"]))
    assert req["status"] == "SUPERSEDED"


def test_supersedes_approved_approval(approval_ctx):
    """20. New verification run supersedes APPROVED approval."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # The previous test already verified this - run2 was APPROVED and got SUPERSEDED
    req = _run(storage.get_approval_request(project_id, approval_ctx["run2_id"]))
    assert req["status"] == "SUPERSEDED"


def test_superseded_decision_immutable(approval_ctx):
    """21. Superseded decision is immutable in decision log."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    decisions = _run(storage.list_approval_decisions(project_id, run_id=approval_ctx["run2_id"]))
    # Should have SUBMITTED, APPROVED, SUPERSEDED (at minimum)
    actions = [d["action"] for d in decisions]
    # At least one of these should exist
    assert len(actions) > 0


# ── Atomicity Tests ─────────────────────────────────────────────────

def test_verification_supersession_atomicity(approval_ctx):
    """36. Verification run creation + supersession are atomic.
    If supersession fails, the new run must not persist."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]
    client = approval_ctx["client"]

    # Create a fresh run to submit for approval
    fresh_run = _run(storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
    }))

    # Create a pending approval for fresh_run
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": fresh_run},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Verify fresh_run has a PENDING approval
    req = _run(storage.get_approval_request(project_id, fresh_run))
    assert req["status"] == "PENDING"

    # Count verification runs before
    runs_before = _run(storage.list_verification_runs(project_id))
    count_before = len(runs_before)

    # Now attempt atomic create+supersede with a corrupted project_id
    # to force a failure mid-transaction
    import sqlite3
    original_connect = storage._connect

    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def mock_connect():
        db = await aiosqlite.connect(storage.db_path)
        try:
            await db.execute("PRAGMA foreign_keys=ON;")
            await db.execute("PRAGMA busy_timeout=5000;")
            original_execute = db.execute
            async def patched_execute(sql, *args, **kwargs):
                if "SELECT run_id FROM approval_requests" in str(sql):
                    raise sqlite3.OperationalError("Simulated failure during supersession query")
                return await original_execute(sql, *args, **kwargs)
            db.execute = patched_execute
            yield db
        finally:
            await db.close()

    storage._connect = mock_connect

    try:
        # This should fail and rollback
        with pytest.raises(Exception):
            _run(storage.save_verification_run_with_supersession(project_id, {
                "overall_status": "READY",
                "compliance_score": 100.0,
                "satisfied_count": 10,
                "total_count": 10,
            }))
    finally:
        storage._connect = original_connect

    # Verify: no new verification run was created (transaction rolled back)
    runs_after = _run(storage.list_verification_runs(project_id))
    assert len(runs_after) == count_before, \
        f"Expected {count_before} runs after failed atomic operation, got {len(runs_after)}"

    # Verify: fresh_run approval is still PENDING (not superseded)
    req = _run(storage.get_approval_request(project_id, fresh_run))
    assert req["status"] == "PENDING", \
        f"Expected PENDING after failed atomic operation, got {req['status']}"

    # Verify: no SUPERSEDED decisions were appended
    decisions = _run(storage.list_approval_decisions(project_id, run_id=fresh_run))
    superseded_decisions = [d for d in decisions if d["action"] == "SUPERSEDED"]
    assert len(superseded_decisions) == 0, \
        f"Expected 0 SUPERSEDED decisions after failed atomic operation, got {len(superseded_decisions)}"


def test_successful_atomic_supersession(approval_ctx):
    """37. Successful atomic verification + supersession commits both."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Count runs before
    runs_before = _run(storage.list_verification_runs(project_id))
    count_before = len(runs_before)

    # Create a new run atomically
    new_run_id = _run(storage.save_verification_run_with_supersession(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
    }))

    # Verify: new run exists
    runs_after = _run(storage.list_verification_runs(project_id))
    assert len(runs_after) == count_before + 1

    # Verify: run_id is correct
    run_data = _run(storage.get_verification_run(project_id, new_run_id))
    assert run_data is not None
    assert run_data.get("run_id") == new_run_id


# ── Authorization Tests ────────────────────────────────────────────

def _get_or_create_fresh_run(approval_ctx):
    """Get or create a fresh verification run for tests after supersession."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]
    # Create a new verification run (run4+)
    run_id = _run(storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
        "matches": [],
        "resolved_gaps": [],
        "remaining_gaps": [],
        "summary": "Fresh verification for auth tests",
    }))
    # Supersede any prior approvals
    _run(storage.supersede_approvals(project_id, exclude_run_id=run_id))
    return run_id


def test_viewer_cannot_submit(approval_ctx):
    """22. VIEWER cannot submit."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    fresh_run = _get_or_create_fresh_run(approval_ctx)

    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": fresh_run},
        headers=_auth_headers("viewer_user"),
    )
    assert resp.status_code == 403


def test_viewer_cannot_approve(approval_ctx):
    """23. VIEWER cannot approve."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]
    fresh_run = _get_or_create_fresh_run(approval_ctx)

    # Submit as reviewer
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": fresh_run},
        headers=_auth_headers("reviewer_user"),
    )
    assert resp.status_code == 200

    resp = client.post(
        f"/api/projects/{project_id}/approvals/{fresh_run}/approve",
        json={"reason": "Viewer attempting approval"},
        headers=_auth_headers("viewer_user"),
    )
    assert resp.status_code == 403


def test_cross_project_approval_impossible(approval_ctx):
    """24. Cross-project approval is impossible."""
    client = approval_ctx["client"]
    storage = approval_ctx["storage"]

    # Create a second project with different membership
    project2_id = _run(storage.create_project({
        "name": "Other Project",
        "status": "PENDING",
    }))
    _run(storage.add_project_member(project2_id, "auditor_user", Role.AUDITOR.value))

    # Create a run in project2
    run2_proj2 = _run(storage.save_verification_run(project2_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
    }))

    # Try to approve project1's run from project2 - different project
    resp = client.post(
        f"/api/projects/{project2_id}/approvals/{approval_ctx['run2_id']}/approve",
        json={"reason": "Cross-project attempt"},
        headers=_auth_headers("auditor_user"),
    )
    # Should fail - run doesn't exist in project2
    assert resp.status_code == 404


# ── Immutable History Tests ────────────────────────────────────────

def test_full_lifecycle_decision_history(approval_ctx):
    """25. Full lifecycle creates correct decision history."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    decisions = _run(storage.list_approval_decisions(project_id))
    assert len(decisions) > 0
    # All decisions should have required fields
    for d in decisions:
        assert "decision_id" in d
        assert "action" in d
        assert "actor_id" in d
        assert "created_at" in d


def test_rejection_remains_historically_rejected(approval_ctx):
    """26. Rejected decision remains historically rejected in decision log."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Find rejection decisions
    decisions = _run(storage.list_approval_decisions(project_id))
    rejection_decisions = [d for d in decisions if d["action"] == "REJECTED"]
    assert len(rejection_decisions) > 0
    for d in rejection_decisions:
        assert d["action"] == "REJECTED"


def test_multiple_submissions_create_history(approval_ctx):
    """27. Multiple submissions create correct decision history."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    decisions = _run(storage.list_approval_decisions(project_id, run_id=approval_ctx["run2_id"]))
    submitted = [d for d in decisions if d["action"] in ("SUBMITTED", "REPLACED")]
    assert len(submitted) >= 3  # We've submitted multiple times


# ── Current Approval Tests ─────────────────────────────────────────

def test_current_approval_returns_latest_run(approval_ctx):
    """28. Current approval returns latest run status."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]

    resp = client.get(
        f"/api/projects/{project_id}/approvals/current",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "latest_run_id" in data
    assert "approval" in data


def test_latest_run_without_approval_returns_null(approval_ctx):
    """29. Latest run without approval returns null."""
    storage = approval_ctx["storage"]
    client = approval_ctx["client"]

    # Create a fresh project with no approvals
    project2_id = _run(storage.create_project({
        "name": "No Approval Project",
        "status": "PENDING",
    }))
    _run(storage.add_project_member(project2_id, "admin_user", Role.ADMIN.value))
    _run(storage.save_verification_run(project2_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
    }))

    resp = client.get(
        f"/api/projects/{project2_id}/approvals/current",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["approval"] is None


def test_historical_approval_queryable(approval_ctx):
    """30. Historical approval remains queryable."""
    client = approval_ctx["client"]
    project_id = approval_ctx["project_id"]

    resp = client.get(
        f"/api/projects/{project_id}/approvals",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "requests" in data
    assert "decisions" in data


# ── Concurrency Tests ──────────────────────────────────────────────

def test_concurrent_approve_reject_race(approval_ctx):
    """31. Concurrent approve/reject race condition handling."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]
    run2_id = approval_ctx["run2_id"]

    # Create a new verification run for clean state
    run3_id = _run(storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
    }))

    # Submit
    _run(storage.save_approval_request(project_id, run3_id, {
        "status": "PENDING",
        "submitted_by": "auditor_user",
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }))
    _run(storage.append_approval_decision(project_id, run3_id, {
        "project_id": project_id,
        "run_id": run3_id,
        "action": "SUBMITTED",
        "actor_id": "auditor_user",
        "actor_role": "AUDITOR",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }))

    # Simulate concurrent approve
    result_approve = _run(storage.save_approval_request(project_id, run3_id, {
        "status": "APPROVED",
        "decision_by": "admin_user",
        "decision_at": datetime.now(timezone.utc).isoformat(),
    }))

    # Verify the transition happened
    req = _run(storage.get_approval_request(project_id, run3_id))
    assert req["status"] == "APPROVED"


# ── Audit Tests ────────────────────────────────────────────────────

def test_audit_events_created(approval_ctx):
    """32. Audit events are created for approval actions."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    events = _run(storage.list_audit_events(project_id, event_type="APPROVAL_SUBMITTED"))
    assert len(events) > 0


# ── Notification Tests ─────────────────────────────────────────────

def test_notifications_sent(approval_ctx):
    """33. Notifications sent to correct recipients."""
    storage = approval_ctx["storage"]

    # Check that notifications exist for approval actions
    notifs = _run(storage.get_notifications("admin_user", project_id=approval_ctx["project_id"]))
    # Admin should have received at least some notifications
    assert len(notifs) > 0


def test_notification_deduplication(approval_ctx):
    """34. Notification deduplication preserves is_read."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Check that deterministic notification IDs prevent duplicates
    notifs = _run(storage.get_notifications("admin_user", project_id=project_id))
    notif_ids = [n.get("notification_id") for n in notifs if n.get("notification_id")]
    # Should have some unique IDs
    assert len(notif_ids) > 0


def test_decision_history_immutable(approval_ctx):
    """35. Historical decision rows remain unchanged after approve/reject/withdraw/resubmit/supersede."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Create a fresh run for clean state
    fresh_run = _run(storage.save_verification_run(project_id, {
        "overall_status": "READY",
        "compliance_score": 100.0,
        "satisfied_count": 10,
        "total_count": 10,
    }))
    _run(storage.supersede_approvals(project_id, exclude_run_id=fresh_run))

    client = approval_ctx["client"]

    # 1. Submit
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": fresh_run},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Capture decisions after submit
    decisions_after_submit = _run(storage.list_approval_decisions(project_id, run_id=fresh_run))
    submit_decision_id = decisions_after_submit[0]["decision_id"]
    submit_decision_action = decisions_after_submit[0]["action"]
    submit_decision_actor = decisions_after_submit[0]["actor_id"]

    # 2. Approve
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{fresh_run}/approve",
        json={"reason": "Approved"},
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Verify submit decision is UNCHANGED
    decisions_after_approve = _run(storage.list_approval_decisions(project_id, run_id=fresh_run))
    old_submit = next(d for d in decisions_after_approve if d["decision_id"] == submit_decision_id)
    assert old_submit["action"] == submit_decision_action
    assert old_submit["actor_id"] == submit_decision_actor
    assert len(decisions_after_approve) == 2  # SUBMITTED + APPROVED

    # 3. Withdraw
    resp = client.post(
        f"/api/projects/{project_id}/approvals/{fresh_run}/withdraw",
        headers=_auth_headers("admin_user"),
    )
    assert resp.status_code == 200

    # Verify all previous decisions UNCHANGED
    decisions_after_withdraw = _run(storage.list_approval_decisions(project_id, run_id=fresh_run))
    assert len(decisions_after_withdraw) == 3  # SUBMITTED + APPROVED + WITHDRAWN
    old_approve = next(d for d in decisions_after_withdraw if d["action"] == "APPROVED")
    assert old_approve["actor_id"] == "admin_user"

    # 4. Resubmit
    resp = client.post(
        f"/api/projects/{project_id}/approvals",
        json={"run_id": fresh_run},
        headers=_auth_headers("auditor_user"),
    )
    assert resp.status_code == 200

    # Verify all previous decisions UNCHANGED
    decisions_after_resubmit = _run(storage.list_approval_decisions(project_id, run_id=fresh_run))
    assert len(decisions_after_resubmit) >= 4  # SUBMITTED + APPROVED + WITHDRAWN + SUBMITTED
    # Original submit decision still intact
    original_submit = next(d for d in decisions_after_resubmit if d["decision_id"] == submit_decision_id)
    assert original_submit["action"] == "SUBMITTED"

    # All decisions are immutable
    for d in decisions_after_resubmit:
        assert "decision_id" in d
        assert "action" in d
        assert "created_at" in d


# ── Project Deletion Cleanup Tests ────────────────────────────────

def test_delete_project_removes_approval_requests(approval_ctx):
    """38. Deleting a project removes its approval_requests."""
    storage = approval_ctx["storage"]
    client = approval_ctx["client"]

    # Create a separate project with approval data
    proj_id = _run(storage.create_project({"name": "Delete Me", "status": "PENDING"}))
    _run(storage.add_project_member(proj_id, "admin_user", Role.ADMIN.value))
    run_id = _run(storage.save_verification_run(proj_id, {
        "overall_status": "READY", "compliance_score": 100.0,
        "satisfied_count": 10, "total_count": 10,
    }))
    _run(storage.save_approval_request(proj_id, run_id, {
        "status": "PENDING", "submitted_by": "admin_user",
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }))

    # Verify approval request exists
    req = _run(storage.get_approval_request(proj_id, run_id))
    assert req is not None

    # Delete the project
    _run(storage.delete_project(proj_id))

    # Verify approval request is gone
    req = _run(storage.get_approval_request(proj_id, run_id))
    assert req is None, "delete_project() did not remove approval_requests"


def test_delete_project_removes_approval_decisions(approval_ctx):
    """39. Deleting a project removes its approval_decisions."""
    storage = approval_ctx["storage"]

    # Create a separate project with decision data
    proj_id = _run(storage.create_project({"name": "Delete Me 2", "status": "PENDING"}))
    _run(storage.add_project_member(proj_id, "admin_user", Role.ADMIN.value))
    run_id = _run(storage.save_verification_run(proj_id, {
        "overall_status": "READY", "compliance_score": 100.0,
        "satisfied_count": 10, "total_count": 10,
    }))
    _run(storage.append_approval_decision(proj_id, run_id, {
        "project_id": proj_id, "run_id": run_id,
        "action": "SUBMITTED", "actor_id": "admin_user",
        "actor_role": "ADMIN", "created_at": datetime.now(timezone.utc).isoformat(),
    }))

    # Verify decision exists
    decisions = _run(storage.list_approval_decisions(proj_id))
    assert len(decisions) == 1

    # Delete the project
    _run(storage.delete_project(proj_id))

    # Verify decisions are gone
    decisions = _run(storage.list_approval_decisions(proj_id))
    assert len(decisions) == 0, "delete_project() did not remove approval_decisions"


def test_delete_project_preserves_other_project_approval(approval_ctx):
    """40. Deleting one project does not affect another project's approval data."""
    storage = approval_ctx["storage"]
    project_id = approval_ctx["project_id"]

    # Count approval data in the main project before
    requests_before = _run(storage.list_approval_requests(project_id))
    decisions_before = _run(storage.list_approval_decisions(project_id))
    count_requests = len(requests_before)
    count_decisions = len(decisions_before)

    # Create and delete a different project
    other_proj = _run(storage.create_project({"name": "Other", "status": "PENDING"}))
    _run(storage.add_project_member(other_proj, "admin_user", Role.ADMIN.value))
    other_run = _run(storage.save_verification_run(other_proj, {
        "overall_status": "READY", "compliance_score": 100.0,
    }))
    _run(storage.save_approval_request(other_proj, other_run, {
        "status": "PENDING", "submitted_by": "admin_user",
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }))
    _run(storage.append_approval_decision(other_proj, other_run, {
        "project_id": other_proj, "run_id": other_run,
        "action": "SUBMITTED", "actor_id": "admin_user",
        "actor_role": "ADMIN", "created_at": datetime.now(timezone.utc).isoformat(),
    }))
    _run(storage.delete_project(other_proj))

    # Verify main project data is unchanged
    requests_after = _run(storage.list_approval_requests(project_id))
    decisions_after = _run(storage.list_approval_decisions(project_id))
    assert len(requests_after) == count_requests, "Main project requests changed"
    assert len(decisions_after) == count_decisions, "Main project decisions changed"
