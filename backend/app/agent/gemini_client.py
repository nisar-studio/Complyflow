"""
ComplyFlow — Shared Gemini Client Configuration

Centralizes HTTP request timeouts, bounded fast-fail retry options, and
user-friendly error formatting for transient Gemini API failures (503, 429,
timeouts) across all ADK tools and services.
"""
from __future__ import annotations

import os

from google import genai
from google.genai import types


def _read_int_env(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return max(minimum, min(maximum, value))


def get_gemini_timeout_seconds() -> int:
    """Per-request timeout for Gemini HTTP calls (default 45s)."""
    return _read_int_env("GEMINI_TIMEOUT_SECONDS", default=45, minimum=5, maximum=300)


def get_gemini_max_attempts() -> int:
    """Total attempts including the initial call (default 2; SDK default is 5)."""
    return _read_int_env("GEMINI_MAX_ATTEMPTS", default=2, minimum=1, maximum=5)


def get_agent_timeout_seconds() -> int:
    """Overall wall-clock timeout for a full ADK agent analysis run (default 180s)."""
    return _read_int_env("GEMINI_AGENT_TIMEOUT_SECONDS", default=180, minimum=30, maximum=600)


def get_step_timeout_seconds() -> int:
    """Max time to wait between streamed ADK events before failing fast."""
    return get_gemini_timeout_seconds() + 20


def get_gemini_model() -> str:
    """Return the configured Gemini model name."""
    return os.environ.get("GEMINI_MODEL", "gemini-3.5-flash")


def get_gemini_http_options() -> types.HttpOptions:
    """Build bounded timeout and retry options for google-genai clients."""
    timeout_ms = get_gemini_timeout_seconds() * 1000
    attempts = get_gemini_max_attempts()
    return types.HttpOptions(
        timeout=timeout_ms,
        retry_options=types.HttpRetryOptions(
            attempts=attempts,
            initial_delay=1.0,
            max_delay=4.0,
            exp_base=2.0,
            http_status_codes=[429, 503, 504],
        ),
    )


def create_gemini_client() -> genai.Client:
    """Create a configured google-genai Client with bounded timeout and retries."""
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or ""
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")
    return genai.Client(api_key=api_key, http_options=get_gemini_http_options())


def format_transient_gemini_error(error_str: str) -> str:
    """Convert raw transient Gemini errors into concise, actionable user messages."""
    lower = error_str.lower()
    model = get_gemini_model()

    if "503" in lower or "unavailable" in lower or "high demand" in lower or "overloaded" in lower:
        return (
            f"The Gemini AI service ({model}) is temporarily experiencing high demand (503). "
            "Please wait a moment and click Retry, or set GEMINI_MODEL to another Flash model in backend/.env."
        )

    if "429" in lower or "resource_exhausted" in lower or "rate limit" in lower or "quota" in lower:
        return (
            f"Gemini API rate limit or quota reached (429) for model {model}. "
            "Please wait briefly and click Retry."
        )

    if (
        "timed out" in lower
        or "timeout" in lower
        or "deadline_exceeded" in lower
        or "readtimeout" in lower
    ):
        return (
            f"The Gemini AI request timed out ({get_gemini_timeout_seconds()}s limit) while "
            f"calling {model}. Please click Retry or switch GEMINI_MODEL in backend/.env."
        )

    return error_str
