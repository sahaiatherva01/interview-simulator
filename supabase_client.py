import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client


# Load .env file explicitly from the project root directory using pathlib
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

# Safe configuration check logs
print(f"Supabase URL configured: {bool(SUPABASE_URL)}")
print(f"Supabase key configured: {bool(SUPABASE_KEY)}")

supabase = None
init_error = None
init_error_type = None  # "SUPABASE_NOT_CONFIGURED", "SUPABASE_AUTH_ERROR", "SUPABASE_SERVICE_ERROR"


class SupabaseNotConfiguredError(Exception):
    """Raised when the database variables are missing or unconfigured."""
    pass


class SupabaseAuthError(Exception):
    """Raised when connection is rejected due to invalid keys or credentials."""
    pass


class SupabaseServiceError(Exception):
    """Raised when there is a connection timeout or network service error."""
    pass


class SupabaseStoragePermissionError(Exception):
    """Raised when the backend key lacks permission to access a storage bucket."""
    pass



def _is_placeholder(value: str | None) -> bool:
    if not value:
        return True

    value = value.strip()

    return (
        value.startswith("your_")
        or value.startswith("your-")
        or value in {
            "YOUR_SUPABASE_URL",
            "YOUR_SUPABASE_KEY",
        }
    )


if not _is_placeholder(SUPABASE_URL) and not _is_placeholder(
    SUPABASE_KEY
):
    try:
        supabase = create_client(
            SUPABASE_URL,
            SUPABASE_KEY
        )
    except Exception as e:
        init_error = e
        msg = str(e).lower()
        if any(kw in msg for kw in ("invalid api key", "invalid key", "auth", "401", "unauthorized", "signature")):
            init_error_type = "SUPABASE_AUTH_ERROR"
        else:
            init_error_type = "SUPABASE_SERVICE_ERROR"
        print(
            f"WARNING: Could not initialize Supabase client: {e}"
        )
else:
    init_error_type = "SUPABASE_NOT_CONFIGURED"
    init_error = ValueError("SUPABASE_URL or SUPABASE_KEY is missing or contains placeholder values.")
    print(
        "WARNING: SUPABASE_URL or SUPABASE_KEY is missing. "
        "Supabase operations will fail."
    )


BUCKET_NAME = "resumes"


def is_configured() -> bool:
    return supabase is not None


def check_connection() -> bool:
    """Perform a lightweight database query to test connection and authorization status."""
    if supabase is None:
        return False
    try:
        supabase.table("resumes").select("id").limit(1).execute()
        return True
    except Exception as e:
        print(f"WARNING: Supabase connection check failed: {e}")
        return False



def _require_client():
    if supabase is None:
        if init_error_type == "SUPABASE_NOT_CONFIGURED":
            raise SupabaseNotConfiguredError(
                "Supabase is not configured. Please add SUPABASE_URL and SUPABASE_KEY to your .env file."
            )
        elif init_error_type == "SUPABASE_AUTH_ERROR":
            raise SupabaseAuthError(
                f"Supabase authentication failed. Invalid API key: {init_error}"
            )
        else:
            raise SupabaseServiceError(
                f"Database service is temporarily unavailable: {init_error}"
            )




def _clean_filename(file_name: str) -> str:
    clean = "".join(
        c for c in file_name
        if c.isalnum() or c in "._-"
    ).strip()

    return clean or "resume.pdf"


# ==========================================
# STORAGE
# ==========================================

def upload_resume(
    file_bytes: bytes,
    file_name: str
) -> str:
    """Upload a resume to the existing 'resumes' bucket."""
    _require_client()

    clean_name = _clean_filename(file_name)

    storage_path = (
        f"{uuid.uuid4()}_{clean_name}"
    )

    try:
        supabase.storage.from_(BUCKET_NAME).upload(
            path=storage_path,
            file=file_bytes,
            file_options={
                "content-type": "application/pdf",
                "upsert": "false",
            }
        )
    except Exception as e:
        msg = str(e).lower()
        if any(kw in msg for kw in ("unauthorized", "permission", "401", "403", "forbidden")):
            raise SupabaseStoragePermissionError(
                f"Storage access denied. Backend key lacks permission to upload to bucket '{BUCKET_NAME}': {e}"
            )
        raise RuntimeError(
            "Could not upload resume to Supabase Storage. "
            f"Make sure a bucket named '{BUCKET_NAME}' exists "
            f"and your backend key has permission. Original error: {e}"
        ) from e

    return storage_path


def download_resume(file_path: str) -> bytes:
    _require_client()

    try:
        return supabase.storage.from_(
            BUCKET_NAME
        ).download(file_path)
    except Exception as e:
        raise RuntimeError(
            f"Could not download resume '{file_path}' "
            f"from Supabase Storage: {e}"
        ) from e


# ==========================================
# RESUME DATABASE
# ==========================================

def insert_resume(
    session_id: str,
    file_path: str
) -> str:
    _require_client()

    response = (
        supabase
        .table("resumes")
        .insert({
            "session_id": session_id,
            "file_path": file_path,
        })
        .execute()
    )

    if not response.data:
        raise RuntimeError(
            "Failed to insert resume into database."
        )

    return response.data[0]["id"]


def update_parsed_resume(
    resume_id: str,
    parsed_json: dict
):
    _require_client()

    (
        supabase
        .table("resumes")
        .update({
            "parsed_json": parsed_json
        })
        .eq("id", resume_id)
        .execute()
    )


def get_resume(resume_id: str) -> dict:
    _require_client()

    response = (
        supabase
        .table("resumes")
        .select("*")
        .eq("id", resume_id)
        .limit(1)
        .execute()
    )

    if not response.data:
        raise KeyError(
            f"Resume {resume_id} not found"
        )

    return response.data[0]


# ==========================================
# INTERVIEW SESSIONS
# ==========================================

def create_interview_session(
    resume_id: str,
    voice_preference: str = None,
    target_role: str = None
) -> str:
    _require_client()

    data = {
        "resume_id": resume_id,
        "status": "in_progress",
    }

    if voice_preference:
        data["voice_preference"] = voice_preference

    if target_role:
        data["target_role"] = target_role

    response = (
        supabase
        .table("interview_sessions")
        .insert(data)
        .execute()
    )

    if not response.data:
        raise RuntimeError(
            "Failed to create interview session."
        )

    return response.data[0]["id"]


def update_interview_session(
    session_id: str,
    voice_preference: str,
    target_role: str,
    status: str = None
):
    _require_client()

    data = {
        "voice_preference": voice_preference or None,
        "target_role": target_role or None,
    }

    if status:
        data["status"] = status

        if status == "completed":
            data["completed_at"] = (
                datetime.now(timezone.utc).isoformat()
            )

    (
        supabase
        .table("interview_sessions")
        .update(data)
        .eq("id", session_id)
        .execute()
    )


def get_interview_session(
    session_id: str
) -> dict:
    _require_client()

    response = (
        supabase
        .table("interview_sessions")
        .select("*")
        .eq("id", session_id)
        .limit(1)
        .execute()
    )

    if not response.data:
        raise KeyError(
            f"Interview session {session_id} not found"
        )

    return response.data[0]


# ==========================================
# QUESTION BANK
# ==========================================

def insert_questions(
    session_id: str,
    questions: list
) -> list:
    _require_client()

    rows = []

    for index, q in enumerate(questions):
        rows.append({
            "session_id": session_id,
            "seed_question": q["question"],
            "source_tag": q.get(
                "source_tag",
                "generic"
            ),
            "topic_question_count": 0,
            "status": "pending",
            "order_index": index,
        })

    response = (
        supabase
        .table("question_bank")
        .insert(rows)
        .execute()
    )

    return response.data or []


def get_active_question(
    session_id: str
) -> dict | None:
    _require_client()

    response = (
        supabase
        .table("question_bank")
        .select("*")
        .eq("session_id", session_id)
        .eq("status", "active")
        .order("order_index")
        .limit(1)
        .execute()
    )

    return response.data[0] if response.data else None


def get_next_pending_question(
    session_id: str
) -> dict | None:
    _require_client()

    response = (
        supabase
        .table("question_bank")
        .select("*")
        .eq("session_id", session_id)
        .eq("status", "pending")
        .order("order_index")
        .limit(1)
        .execute()
    )

    return response.data[0] if response.data else None


def update_question_status(
    question_id: str,
    status: str
):
    if status not in {
        "pending",
        "active",
        "done",
    }:
        raise ValueError(
            "Invalid question status."
        )

    _require_client()

    (
        supabase
        .table("question_bank")
        .update({"status": status})
        .eq("id", question_id)
        .execute()
    )


def increment_topic_question_count(
    question_id: str
) -> int:
    _require_client()

    response = (
        supabase
        .table("question_bank")
        .select("topic_question_count")
        .eq("id", question_id)
        .limit(1)
        .execute()
    )

    if not response.data:
        raise KeyError(
            f"Question {question_id} not found"
        )

    current = (
        response.data[0].get(
            "topic_question_count"
        ) or 0
    )

    new_count = current + 1

    (
        supabase
        .table("question_bank")
        .update({
            "topic_question_count": new_count
        })
        .eq("id", question_id)
        .execute()
    )

    return new_count


# ==========================================
# TRANSCRIPT
# ==========================================

def insert_transcript_turn(
    session_id: str,
    question_bank_id: str,
    question_text: str,
    answer_text: str | None,
    is_followup: bool,
    gemini_evaluation: str = None,
    reasoning_tag: str = None,
) -> dict | None:
    """
    Insert an interview turn.

    answer_text intentionally accepts None because a follow-up
    question is inserted before the candidate answers it.
    The transcript.answer_text DB column must therefore be nullable.
    """
    _require_client()

    data = {
        "session_id": session_id,
        "question_bank_id": question_bank_id,
        "question_text": question_text,
        "answer_text": answer_text,
        "is_followup": is_followup,
    }

    if gemini_evaluation:
        data["gemini_evaluation"] = gemini_evaluation

    if reasoning_tag:
        data["reasoning_tag"] = reasoning_tag

    response = (
        supabase
        .table("transcript")
        .insert(data)
        .execute()
    )

    return response.data[0] if response.data else None


def get_session_transcript(
    session_id: str
) -> list:
    _require_client()

    response = (
        supabase
        .table("transcript")
        .select("*")
        .eq("session_id", session_id)
        .order("created_at")
        .execute()
    )

    return response.data or []


# ==========================================
# FEEDBACK REPORT
# ==========================================

def upsert_feedback_report(
    session_id: str,
    overall_score: float,
    topic_scores: list,
    summary_text: str
) -> dict | None:
    _require_client()

    data = {
        "session_id": session_id,
        "overall_score": overall_score,
        "topic_scores": topic_scores,
        "summary_text": summary_text,
    }

    response = (
        supabase
        .table("feedback_report")
        .upsert(
            data,
            on_conflict="session_id"
        )
        .execute()
    )

    return response.data[0] if response.data else None


def get_feedback_report(
    session_id: str
) -> dict | None:
    _require_client()

    response = (
        supabase
        .table("feedback_report")
        .select("*")
        .eq("session_id", session_id)
        .limit(1)
        .execute()
    )

    return response.data[0] if response.data else None
