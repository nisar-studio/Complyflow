"""
ComplyFlow — Cross-Project Search Routes

Provides:
  GET /api/search  (cross-project search across all authorized projects)

Searches projects, documents, requirements, tasks, issues, and audit events
for the authenticated user. Results are restricted to projects the user
is a member of.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api._shared import _get_storage
from app.services.auth_service import get_current_user

router = APIRouter()

# ── Helpers ────────────────────────────────────────────────────────


def _escape_like(s: str) -> str:
    """Escape LIKE metacharacters for literal substring search."""
    s = s.replace("\\", "\\\\")
    s = s.replace("%", "\\%")
    s = s.replace("_", "\\_")
    return s


def _make_snippet(text: Optional[str], query: str, max_len: int = 120) -> Optional[str]:
    """Extract a bounded snippet around the first match in text."""
    if not text:
        return None
    lower_text = text.lower()
    lower_q = query.lower()
    idx = lower_text.find(lower_q)
    if idx == -1:
        # No exact substring match in this field; return truncated beginning
        snippet = text[:max_len].strip()
        return snippet + "..." if len(text) > max_len else snippet or None
    start = max(0, idx - 40)
    end = min(len(text), idx + len(query) + 80)
    snippet = text[start:end].strip()
    if start > 0:
        snippet = "..." + snippet
    if end < len(text):
        snippet = snippet + "..."
    return snippet or None


def _score_match(field_value: Optional[str], query: str) -> int:
    """Simple deterministic relevance score. Higher = more relevant."""
    if not field_value:
        return 0
    lower_val = field_value.lower()
    lower_q = query.lower()
    if lower_val == lower_q:
        return 100  # Exact match
    if lower_val.startswith(lower_q):
        return 80  # Prefix match
    if f" {lower_q}" in lower_val:
        return 60  # Word-boundary match
    if lower_q in lower_val:
        return 40  # Substring match
    return 0


# ── Search Endpoint ────────────────────────────────────────────────


@router.get("/search")
async def search(
    q: str = Query(..., min_length=2, max_length=100, description="Search query"),
    type: str = Query("all", description="Entity type filter: all, project, document, requirement, task, issue, audit"),
    limit: int = Query(20, ge=1, le=50, description="Results per entity type"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Cross-project search across all projects the user is authorized to access.

    Returns grouped results by entity type. Each result includes project context.
    Search is case-insensitive and supports partial matching.
    """
    storage = _get_storage()
    user_id = current_user["user_id"]

    # Validate query
    query = q.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Search query cannot be empty or whitespace-only.")

    # Validate type filter
    allowed_types = {"all", "project", "document", "requirement", "task", "issue", "audit"}
    if type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Invalid type '{type}'. Allowed: {', '.join(sorted(allowed_types))}")

    # Get authorized project IDs
    user_projects = await storage.list_user_projects(user_id)
    authorized_project_ids = [p["project_id"] for p in user_projects]
    authorized_project_names = {p["project_id"]: p.get("name", "") for p in user_projects}

    if not authorized_project_ids:
        return {
            "query": query,
            "total_results": 0,
            "results": {
                "projects": [],
                "documents": [],
                "requirements": [],
                "tasks": [],
                "issues": [],
                "audit_events": [],
            },
        }

    # Escape LIKE metacharacters for literal search
    like_pattern = f"%{_escape_like(query)}%"
    results: Dict[str, list] = {
        "projects": [],
        "documents": [],
        "requirements": [],
        "tasks": [],
        "issues": [],
        "audit_events": [],
    }

    # ── Search Projects ────────────────────────────────────────
    if type in ("all", "project"):
        for proj in user_projects:
            name = proj.get("name", "")
            status_val = proj.get("overall_status") or proj.get("status", "")
            combined = f"{name} {status_val}".lower()
            if query.lower() in combined:
                score = max(_score_match(name, query), _score_match(status_val, query))
                results["projects"].append({
                    "type": "project",
                    "project_id": proj["project_id"],
                    "name": name,
                    "score": score,
                    "status": status_val,
                    "compliance_score": proj.get("compliance_score"),
                    "created_at": proj.get("created_at"),
                    "snippet": None,
                })
        results["projects"].sort(key=lambda x: (-x["score"], x["name"]))

    # ── Search Documents ───────────────────────────────────────
    if type in ("all", "document"):
        placeholders = ",".join("?" for _ in authorized_project_ids)
        async with storage._connect() as db:
            db.row_factory = None
            async with db.execute(
                f"SELECT project_id, doc_id, name, role, data_json FROM documents WHERE project_id IN ({placeholders})",
                authorized_project_ids,
            ) as cursor:
                rows = await cursor.fetchall()
                for row in rows:
                    proj_id, doc_id, name, role, data_json = row
                    combined = f"{name} {role}".lower()
                    if query.lower() in combined:
                        score = max(_score_match(name, query), _score_match(role, query))
                        results["documents"].append({
                            "type": "document",
                            "project_id": proj_id,
                            "project_name": authorized_project_names.get(proj_id, ""),
                            "doc_id": doc_id,
                            "name": name,
                            "role": role,
                            "score": score,
                            "snippet": _make_snippet(name, query),
                        })
        results["documents"].sort(key=lambda x: (-x["score"], x["name"]))

    # ── Search Requirements ────────────────────────────────────
    if type in ("all", "requirement"):
        placeholders = ",".join("?" for _ in authorized_project_ids)
        async with storage._connect() as db:
            db.row_factory = None
            async with db.execute(
                f"""SELECT project_id, requirement_id, title, description, required_evidence, priority
                    FROM requirements WHERE project_id IN ({placeholders})""",
                authorized_project_ids,
            ) as cursor:
                rows = await cursor.fetchall()
                for row in rows:
                    proj_id, req_id, title, desc, evidence, priority = row
                    searchable = f"{title or ''} {desc or ''} {evidence or ''} {priority or ''}"
                    if query.lower() in searchable.lower():
                        score = max(
                            _score_match(title, query),
                            _score_match(desc, query),
                            _score_match(evidence, query),
                            _score_match(priority, query),
                        )
                        results["requirements"].append({
                            "type": "requirement",
                            "project_id": proj_id,
                            "project_name": authorized_project_names.get(proj_id, ""),
                            "requirement_id": req_id,
                            "title": title,
                            "priority": priority,
                            "score": score,
                            "snippet": _make_snippet(desc, query),
                        })
        results["requirements"].sort(key=lambda x: (-x["score"], x.get("title") or ""))

    # ── Search Tasks ───────────────────────────────────────────
    if type in ("all", "task"):
        placeholders = ",".join("?" for _ in authorized_project_ids)
        async with storage._connect() as db:
            db.row_factory = None
            async with db.execute(
                f"""SELECT project_id, task_id, title, severity, required_action, status
                    FROM tasks WHERE project_id IN ({placeholders})""",
                authorized_project_ids,
            ) as cursor:
                rows = await cursor.fetchall()
                for row in rows:
                    proj_id, task_id, title, severity, action, status_val = row
                    searchable = f"{title or ''} {severity or ''} {action or ''} {status_val or ''}"
                    if query.lower() in searchable.lower():
                        score = max(
                            _score_match(title, query),
                            _score_match(action, query),
                            _score_match(severity, query),
                        )
                        results["tasks"].append({
                            "type": "task",
                            "project_id": proj_id,
                            "project_name": authorized_project_names.get(proj_id, ""),
                            "task_id": task_id,
                            "title": title,
                            "severity": severity,
                            "status": status_val,
                            "score": score,
                            "snippet": _make_snippet(action, query),
                        })
        results["tasks"].sort(key=lambda x: (-x["score"], x.get("title") or ""))

    # ── Search Issues ──────────────────────────────────────────
    if type in ("all", "issue"):
        placeholders = ",".join("?" for _ in authorized_project_ids)
        async with storage._connect() as db:
            db.row_factory = None
            async with db.execute(
                f"""SELECT project_id, gap_id, gap_type, severity, description
                    FROM issues WHERE project_id IN ({placeholders})""",
                authorized_project_ids,
            ) as cursor:
                rows = await cursor.fetchall()
                for row in rows:
                    proj_id, gap_id, gap_type, severity, desc = row
                    searchable = f"{gap_type or ''} {severity or ''} {desc or ''}"
                    if query.lower() in searchable.lower():
                        score = max(
                            _score_match(desc, query),
                            _score_match(gap_type, query),
                            _score_match(severity, query),
                        )
                        results["issues"].append({
                            "type": "issue",
                            "project_id": proj_id,
                            "project_name": authorized_project_names.get(proj_id, ""),
                            "gap_id": gap_id,
                            "gap_type": gap_type,
                            "severity": severity,
                            "score": score,
                            "snippet": _make_snippet(desc, query),
                        })
        results["issues"].sort(key=lambda x: (-x["score"], x.get("gap_type") or ""))

    # ── Search Audit Events ────────────────────────────────────
    if type in ("all", "audit"):
        placeholders = ",".join("?" for _ in authorized_project_ids)
        async with storage._connect() as db:
            db.row_factory = None
            async with db.execute(
                f"""SELECT project_id, event_id, event_type, summary, description, timestamp
                    FROM audit_events WHERE project_id IN ({placeholders})""",
                authorized_project_ids,
            ) as cursor:
                rows = await cursor.fetchall()
                for row in rows:
                    proj_id, event_id, event_type, summary, desc, timestamp = row
                    searchable = f"{event_type or ''} {summary or ''} {desc or ''}"
                    if query.lower() in searchable.lower():
                        score = max(
                            _score_match(summary, query),
                            _score_match(event_type, query),
                            _score_match(desc, query),
                        )
                        results["audit_events"].append({
                            "type": "audit_event",
                            "project_id": proj_id,
                            "project_name": authorized_project_names.get(proj_id, ""),
                            "event_id": event_id,
                            "event_type": event_type,
                            "timestamp": timestamp,
                            "score": score,
                            "snippet": _make_snippet(summary, query),
                        })
        results["audit_events"].sort(key=lambda x: (-x["score"], x.get("timestamp") or ""))

    # ── Apply pagination per type ──────────────────────────────
    total_results = 0
    for key in results:
        items = results[key]
        total_results += len(items)
        results[key] = items[offset: offset + limit]

    return {
        "query": query,
        "total_results": total_results,
        "results": results,
    }
