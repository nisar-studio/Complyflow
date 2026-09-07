"""
ComplyFlow — Approval Workflow Routes

Provides:
  POST   /api/projects/{id}/approvals                         (submit for approval)
  POST   /api/projects/{id}/approvals/{run_id}/approve        (approve)
  POST   /api/projects/{id}/approvals/{run_id}/reject         (reject)
  POST   /api/projects/{id}/approvals/{run_id}/withdraw       (withdraw)
  GET    /api/projects/{id}/approvals                         (list history)
  GET    /api/projects/{id}/approvals/current                 (current approval status)

Two-table model:
  approval_requests — mutable current-state projection
  approval_decisions — immutable append-only decision log
"""
from __future__ import annotations

import uuid as _uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api._shared import _emit_factory, _get_storage
from app.services.auth_service import get_project_member_context, require_permission
from app.services.audit_service import record_audit_event

router = APIRouter()

MIN_REJECTION_REASON_LENGTH = 10


# ── Models ─────────────────────────────────────────────────────────

class ApprovalSubmitPayload(BaseModel):
    run_id: str


class ApprovalDecisionPayload(BaseModel):
    reason: Optional[str] = ""


class ApprovalRejectPayload(BaseModel):
    reason: str


# ── Helpers ────────────────────────────────────────────────────────

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _get_latest_run_number(storage, project_id: str) -> int:
    """Get the latest verification run number for a project."""
    runs = await storage.list_verification_runs(project_id)
    if not runs:
        return 0
    return max(r.get("run_number", 0) for r in runs)


async def _resolve_run_id(storage, project_id: str, run_id: str) -> Optional[Dict[str, Any]]:
    """Resolve a run_id to a verification run, supporting both 'run_N' and numeric forms."""
    run = await storage.get_verification_run(project_id, run_id)
    if run:
        return run
    return None


async def _transition_approval(storage, project_id: str, run_id: str,
                                new_status: str, action: str,
                                actor_id: str, actor_role: str,
                                reason: str = "",
                                request_data: Optional[Dict[str, Any]] = None) -> str:
    """Atomically update approval_requests and append to approval_decisions in one transaction.
    Returns the decision_id."""
    now = _now()

    # Build request update data
    update_data = request_data or {}
    update_data["status"] = new_status
    if action in ("APPROVED", "REJECTED"):
        update_data["decision_by"] = actor_id
        update_data["decision_at"] = now
    if reason:
        update_data["reason"] = reason

    # Build decision data
    decision_data = {
        "project_id": project_id,
        "run_id": run_id,
        "action": action,
        "actor_id": actor_id,
        "actor_role": actor_role,
        "reason": reason,
        "created_at": now,
    }

    # Atomic: both in one transaction
    decision_id = await storage.transition_approval(project_id, run_id, update_data, decision_data)
    return decision_id


# ── Submit for Approval ────────────────────────────────────────────

@router.post("/projects/{project_id}/approvals")
async def submit_approval(
    project_id: str,
    payload: ApprovalSubmitPayload,
    ctx: Dict[str, Any] = Depends(require_permission("approval:submit")),
):
    """Submit a verification run for approval. Only the latest run may be submitted."""
    storage = _get_storage()
    run_id = payload.run_id.strip()

    # 1. Verify run exists and belongs to project
    run = await _resolve_run_id(storage, project_id, run_id)
    if not run:
        raise HTTPException(status_code=404, detail=f"Verification run '{run_id}' not found in this project.")

    # 2. Verify this is the latest verification run
    latest_run_number = await _get_latest_run_number(storage, project_id)
    submitted_run_number = run.get("run_number", 0)
    if submitted_run_number < latest_run_number:
        raise HTTPException(
            status_code=409,
            detail=f"Only the latest verification run (run_{latest_run_number}) may be submitted for approval. "
                   f"Run '{run_id}' is not the latest."
        )

    # 3. Check for existing active approval for this run
    existing = await storage.get_approval_request(project_id, run_id)
    if existing:
        existing_status = existing.get("status", "")
        if existing_status == "APPROVED":
            raise HTTPException(status_code=409, detail=f"Run '{run_id}' is already approved.")
        if existing_status == "PENDING":
            # Replace existing PENDING request atomically
            actor_id = ctx["user"]["user_id"]
            actor_role = ctx["role"]
            now = _now()
            update_data = {
                "status": "PENDING",
                "submitted_by": actor_id,
                "submitted_at": now,
                "decision_by": None,
                "decision_at": None,
            }
            decision_id = await storage.transition_approval(project_id, run_id, update_data, {
                "project_id": project_id,
                "run_id": run_id,
                "action": "SUBMITTED",
                "actor_id": actor_id,
                "actor_role": actor_role,
                "reason": "",
                "created_at": now,
            })

            # Audit event
            await record_audit_event(
                storage=storage,
                project_id=project_id,
                event_type="APPROVAL_SUBMITTED",
                actor_type="AUDITOR",
                actor_id=actor_id,
                run_id=run_id,
                summary=f"Approval request re-submitted for verification run {run_id}.",
                metadata={"run_id": run_id, "action": "replaced_pending"},
            )

            request_record = await storage.get_approval_request(project_id, run_id)
            return {"approval": request_record, "decision_id": decision_id}

    # 4. Create new approval request atomically
    actor_id = ctx["user"]["user_id"]
    actor_role = ctx["role"]
    now = _now()
    request_data = {
        "status": "PENDING",
        "reason": "",
        "submitted_by": actor_id,
        "submitted_at": now,
        "decision_by": None,
        "decision_at": None,
    }
    decision_id = await storage.transition_approval(project_id, run_id, request_data, {
        "project_id": project_id,
        "run_id": run_id,
        "action": "SUBMITTED",
        "actor_id": actor_id,
        "actor_role": actor_role,
        "reason": "",
        "created_at": now,
    })

    # Audit event
    await record_audit_event(
        storage=storage,
        project_id=project_id,
        event_type="APPROVAL_SUBMITTED",
        actor_type="AUDITOR",
        actor_id=actor_id,
        run_id=run_id,
        summary=f"Approval request submitted for verification run {run_id}.",
        metadata={"run_id": run_id, "action": "submitted"},
    )

    # Notifications — notify all project members except submitter
    members = await storage.list_project_members(project_id)
    for member in members:
        member_id = member.get("user_id")
        if member_id and member_id != actor_id:
            await storage.save_notification(
                user_id=member_id,
                notification={
                    "notification_id": f"approval_requested:{project_id}:{run_id}:{member_id}",
                    "project_id": project_id,
                    "type": "APPROVAL_REQUESTED",
                    "title": "Approval Requested",
                    "message": f"A verification run has been submitted for approval.",
                    "metadata": {"run_id": run_id, "submitted_by": actor_id},
                },
            )

    # SSE event
    emit_event = _emit_factory(project_id, storage)
    emit_event({
        "type": "APPROVAL_STATUS_CHANGED",
        "project_id": project_id,
        "run_id": run_id,
        "status": "PENDING",
        "timestamp": now,
    })

    request_record = await storage.get_approval_request(project_id, run_id)
    return {"approval": request_record, "decision_id": decision_id}


# ── Approve ────────────────────────────────────────────────────────

@router.post("/projects/{project_id}/approvals/{run_id}/approve")
async def approve_approval(
    project_id: str,
    run_id: str,
    payload: ApprovalDecisionPayload = ApprovalDecisionPayload(),
    ctx: Dict[str, Any] = Depends(require_permission("approval:decide")),
):
    """Approve a pending approval request. Separation of duties enforced."""
    storage = _get_storage()
    actor_id = ctx["user"]["user_id"]
    actor_role = ctx["role"]

    # 1. Get current request
    existing = await storage.get_approval_request(project_id, run_id)
    if not existing:
        raise HTTPException(status_code=404, detail=f"No approval request found for run '{run_id}'.")

    if existing["status"] != "PENDING":
        raise HTTPException(status_code=409, detail=f"Approval request for run '{run_id}' is not pending (current: {existing['status']}).")

    # 2. Separation of duties
    if actor_id == existing.get("submitted_by"):
        raise HTTPException(status_code=400, detail="Cannot approve or reject your own submission.")

    # 3. Atomic transition: PENDING → APPROVED
    now = _now()
    update_data = {
        "status": "APPROVED",
        "submitted_by": existing.get("submitted_by", ""),
        "submitted_at": existing.get("submitted_at", ""),
        "decision_by": actor_id,
        "decision_at": now,
        "reason": payload.reason or "",
    }
    # 4. Atomic: both in one transaction
    decision_id = await storage.transition_approval(project_id, run_id, update_data, {
        "project_id": project_id,
        "run_id": run_id,
        "action": "APPROVED",
        "actor_id": actor_id,
        "actor_role": actor_role,
        "reason": payload.reason or "",
        "created_at": now,
    })

    # 5. Audit event
    await record_audit_event(
        storage=storage,
        project_id=project_id,
        event_type="APPROVAL_APPROVED",
        actor_type="AUDITOR",
        actor_id=actor_id,
        run_id=run_id,
        summary=f"Verification run {run_id} approved by {actor_id}.",
        metadata={"run_id": run_id, "decision_by": actor_id, "reason": payload.reason},
    )

    # 6. Notification to submitter
    submitted_by = existing.get("submitted_by")
    if submitted_by and submitted_by != actor_id:
        await storage.save_notification(
            user_id=submitted_by,
            notification={
                "notification_id": f"approval_granted:{project_id}:{run_id}:{submitted_by}",
                "project_id": project_id,
                "type": "APPROVAL_GRANTED",
                "title": "Approval Granted",
                "message": f"Your approval request for verification run {run_id} has been approved.",
                "metadata": {"run_id": run_id, "decision_by": actor_id},
            },
        )

    # 7. SSE event
    emit_event = _emit_factory(project_id, storage)
    emit_event({
        "type": "APPROVAL_STATUS_CHANGED",
        "project_id": project_id,
        "run_id": run_id,
        "status": "APPROVED",
        "timestamp": now,
    })

    request_record = await storage.get_approval_request(project_id, run_id)
    return {"approval": request_record, "decision_id": decision_id}


# ── Reject ─────────────────────────────────────────────────────────

@router.post("/projects/{project_id}/approvals/{run_id}/reject")
async def reject_approval(
    project_id: str,
    run_id: str,
    payload: ApprovalRejectPayload,
    ctx: Dict[str, Any] = Depends(require_permission("approval:decide")),
):
    """Reject a pending approval request. Requires a reason."""
    storage = _get_storage()
    actor_id = ctx["user"]["user_id"]
    actor_role = ctx["role"]

    # 1. Validate reason
    reason = (payload.reason or "").strip()
    if len(reason) < MIN_REJECTION_REASON_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Rejection reason must be at least {MIN_REJECTION_REASON_LENGTH} characters."
        )

    # 2. Get current request
    existing = await storage.get_approval_request(project_id, run_id)
    if not existing:
        raise HTTPException(status_code=404, detail=f"No approval request found for run '{run_id}'.")

    if existing["status"] != "PENDING":
        raise HTTPException(status_code=409, detail=f"Approval request for run '{run_id}' is not pending (current: {existing['status']}).")

    # 3. Separation of duties
    if actor_id == existing.get("submitted_by"):
        raise HTTPException(status_code=400, detail="Cannot approve or reject your own submission.")

    # 4. Atomic transition: PENDING → REJECTED
    now = _now()
    update_data = {
        "status": "REJECTED",
        "submitted_by": existing.get("submitted_by", ""),
        "submitted_at": existing.get("submitted_at", ""),
        "decision_by": actor_id,
        "decision_at": now,
        "reason": reason,
    }
    # 5. Atomic: both in one transaction
    decision_id = await storage.transition_approval(project_id, run_id, update_data, {
        "project_id": project_id,
        "run_id": run_id,
        "action": "REJECTED",
        "actor_id": actor_id,
        "actor_role": actor_role,
        "reason": reason,
        "created_at": now,
    })

    # 6. Audit event
    await record_audit_event(
        storage=storage,
        project_id=project_id,
        event_type="APPROVAL_REJECTED",
        actor_type="AUDITOR",
        actor_id=actor_id,
        run_id=run_id,
        summary=f"Verification run {run_id} rejected by {actor_id}. Reason: {reason[:100]}",
        metadata={"run_id": run_id, "decision_by": actor_id, "reason": reason},
    )

    # 7. Notification to submitter
    submitted_by = existing.get("submitted_by")
    if submitted_by and submitted_by != actor_id:
        await storage.save_notification(
            user_id=submitted_by,
            notification={
                "notification_id": f"approval_rejected:{project_id}:{run_id}:{submitted_by}",
                "project_id": project_id,
                "type": "APPROVAL_REJECTED",
                "title": "Approval Rejected",
                "message": f"Your approval request for verification run {run_id} has been rejected.",
                "metadata": {"run_id": run_id, "decision_by": actor_id, "reason": reason},
            },
        )

    # 8. SSE event
    emit_event = _emit_factory(project_id, storage)
    emit_event({
        "type": "APPROVAL_STATUS_CHANGED",
        "project_id": project_id,
        "run_id": run_id,
        "status": "REJECTED",
        "timestamp": now,
    })

    request_record = await storage.get_approval_request(project_id, run_id)
    return {"approval": request_record, "decision_id": decision_id}


# ── Withdraw ───────────────────────────────────────────────────────

@router.post("/projects/{project_id}/approvals/{run_id}/withdraw")
async def withdraw_approval(
    project_id: str,
    run_id: str,
    ctx: Dict[str, Any] = Depends(require_permission("approval:withdraw")),
):
    """Withdraw an approval request (PENDING or APPROVED). Only submitter or ADMIN."""
    storage = _get_storage()
    actor_id = ctx["user"]["user_id"]
    actor_role = ctx["role"]

    # 1. Get current request
    existing = await storage.get_approval_request(project_id, run_id)
    if not existing:
        raise HTTPException(status_code=404, detail=f"No approval request found for run '{run_id}'.")

    if existing["status"] not in ("PENDING", "APPROVED"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot withdraw approval request in '{existing['status']}' state."
        )

    # 2. Authorization: only submitter or ADMIN
    is_submitter = actor_id == existing.get("submitted_by")
    is_admin = actor_role == "ADMIN"
    if not is_submitter and not is_admin:
        raise HTTPException(
            status_code=403,
            detail="Only the original submitter or an ADMIN can withdraw this approval request."
        )

    # 3. Atomic transition: PENDING/APPROVED → WITHDRAWN
    now = _now()
    update_data = {
        "status": "WITHDRAWN",
        "submitted_by": existing.get("submitted_by", ""),
        "submitted_at": existing.get("submitted_at", ""),
        "decision_by": actor_id,
        "decision_at": now,
    }
    # 4. Atomic: both in one transaction
    decision_id = await storage.transition_approval(project_id, run_id, update_data, {
        "project_id": project_id,
        "run_id": run_id,
        "action": "WITHDRAWN",
        "actor_id": actor_id,
        "actor_role": actor_role,
        "reason": "",
        "created_at": now,
    })

    # 5. Audit event
    await record_audit_event(
        storage=storage,
        project_id=project_id,
        event_type="APPROVAL_WITHDRAWN",
        actor_type="AUDITOR",
        actor_id=actor_id,
        run_id=run_id,
        summary=f"Approval request for verification run {run_id} withdrawn by {actor_id}.",
        metadata={"run_id": run_id, "action": "withdrawn"},
    )

    # 6. SSE event
    emit_event = _emit_factory(project_id, storage)
    emit_event({
        "type": "APPROVAL_STATUS_CHANGED",
        "project_id": project_id,
        "run_id": run_id,
        "status": "WITHDRAWN",
        "timestamp": now,
    })

    request_record = await storage.get_approval_request(project_id, run_id)
    return {"approval": request_record, "decision_id": decision_id}


# ── List Approval History ──────────────────────────────────────────

@router.get("/projects/{project_id}/approvals")
async def list_approvals(
    project_id: str,
    run_id: Optional[str] = None,
    limit: int = 20,
    offset: int = 0,
    ctx: Dict[str, Any] = Depends(require_permission("approval:view")),
):
    """List approval requests and decision history for a project."""
    storage = _get_storage()

    # Get approval requests (optionally filtered by run_id)
    requests = await storage.list_approval_requests(project_id, run_id=run_id, limit=limit, offset=offset)

    # Get decision history (optionally filtered by run_id)
    decisions = await storage.list_approval_decisions(project_id, run_id=run_id, limit=limit, offset=offset)

    return {
        "requests": requests,
        "decisions": decisions,
        "total_requests": len(requests),
        "total_decisions": len(decisions),
    }


# ── Get Current Approval Status ────────────────────────────────────

@router.get("/projects/{project_id}/approvals/current")
async def get_current_approval(
    project_id: str,
    ctx: Dict[str, Any] = Depends(require_permission("approval:view")),
):
    """Get the approval status for the latest verification run."""
    storage = _get_storage()

    # 1. Get latest verification run
    runs = await storage.list_verification_runs(project_id)
    if not runs:
        return {"approval": None, "latest_run": None}

    latest_run = max(runs, key=lambda r: r.get("run_number", 0))
    latest_run_id = latest_run.get("run_id", "")
    latest_run_number = latest_run.get("run_number", 0)

    # 2. Get approval request for latest run
    request = await storage.get_approval_request(project_id, latest_run_id)

    # 3. Get the full run data for metadata
    run_data = await storage.get_verification_run(project_id, latest_run_id)

    result = {
        "latest_run_id": latest_run_id,
        "latest_run_number": latest_run_number,
    }

    if request:
        result["approval"] = {
            "run_id": request["run_id"],
            "status": request["status"],
            "submitted_by": request["submitted_by"],
            "submitted_at": request["submitted_at"],
            "decision_by": request.get("decision_by"),
            "decision_at": request.get("decision_at"),
            "reason": request.get("reason", ""),
        }
    else:
        result["approval"] = None

    if run_data:
        result["compliance_score"] = run_data.get("compliance_score")
        result["overall_status"] = run_data.get("overall_status")

    return result
