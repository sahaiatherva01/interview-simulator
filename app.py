import io
import json
import uuid

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from pypdf import PdfReader

import supabase_client
from supabase_client import (
    SupabaseNotConfiguredError,
    SupabaseAuthError,
    SupabaseServiceError,
    SupabaseStoragePermissionError
)
import gemini_client




app = Flask(__name__, static_folder="static")
CORS(app)


# ==========================================
# PDF HELPERS
# ==========================================

def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """Extract readable text from a PDF and normalize it for fast AI parsing."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages = []

    for page in reader.pages:
        extracted = page.extract_text()
        if extracted:
            pages.append(extracted)

    text = "\n".join(pages).strip()

    # Normalize excessive whitespace produced by PDF extraction.
    lines = []
    previous_blank = False

    for raw_line in text.splitlines():
        line = " ".join(raw_line.split())

        if not line:
            if not previous_blank:
                lines.append("")
            previous_blank = True
            continue

        lines.append(line)
        previous_blank = False

    text = "\n".join(lines).strip()

    # Normal resumes are far below this size. This prevents accidental
    # giant PDFs from creating slow/expensive Gemini prompts.
    return text[:24000]


# ==========================================
# HEALTH / STATIC ROUTES
# ==========================================

@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/api/health", methods=["GET"])
def health():
    """backend health check with dynamic connection diagnostics."""
    supabase_ok = supabase_client.is_configured()
    gemini_ok = gemini_client.is_configured()
    supabase_conn = False

    if supabase_ok:
        supabase_conn = supabase_client.check_connection()

    status = "ok" if (supabase_ok and gemini_ok and supabase_conn) else "error"

    return jsonify({
        "status": status,
        "supabase_configured": supabase_ok,
        "gemini_configured": gemini_ok,
        "supabase_connection": supabase_conn
    }), 200



def handle_route_exception(e, operation="unknown"):
    print(f"Error in {operation}: {e}")

    # 1. Supabase custom exception types
    if isinstance(e, SupabaseNotConfiguredError):
        return jsonify({
            "success": False,
            "error": "SUPABASE_NOT_CONFIGURED",
            "message": "Database configuration is missing. Please check your environment variables."
        }), 500
    elif isinstance(e, SupabaseAuthError):
        return jsonify({
            "success": False,
            "error": "SUPABASE_AUTH_ERROR",
            "message": "Database authentication failed. Please verify your SUPABASE_KEY."
        }), 401
    elif isinstance(e, SupabaseStoragePermissionError):
        return jsonify({
            "success": False,
            "error": "STORAGE_PERMISSION_ERROR",
            "message": "Resume storage is unavailable due to permission settings."
        }), 403
    elif isinstance(e, SupabaseServiceError):
        return jsonify({
            "success": False,
            "error": "SUPABASE_SERVICE_ERROR",
            "message": "Database service is temporarily unavailable."
        }), 503

    # 2. Gemini-specific Quota or Rate-Limit errors
    elif isinstance(e, gemini_client.GeminiQuotaExceededError):
        return jsonify({
            "success": False,
            "error": "AI_QUOTA_EXCEEDED",
            "message": "Intervia AI is temporarily unavailable because the AI request limit has been reached. Your interview progress has been saved. Please try again shortly."
        }), 429
    elif isinstance(e, gemini_client.GeminiRateLimitedError):
        return jsonify({
            "success": False,
            "error": "AI_RATE_LIMITED",
            "message": "AI is temporarily busy. Your progress is saved. Try again."
        }), 429

    # 3. Detect general PostgREST / Supabase database connection issues
    error_class_name = e.__class__.__name__
    is_db_error = any(
        kw in error_class_name.lower()
        for kw in ("postgrest", "supabase", "gotrue", "storageapi")
    )

    if is_db_error:
        msg = str(e).lower()
        if any(kw in msg for kw in ("permission denied", "violates row-level security policy", "policy", "403", "forbidden")):
            return jsonify({
                "success": False,
                "error": "DATABASE_PERMISSION_ERROR",
                "message": "Database access denied. Please verify your Row Level Security (RLS) policies."
            }), 403
        elif any(kw in msg for kw in ("auth", "unauthorized", "api key", "invalid signature", "jwt", "401")):
            return jsonify({
                "success": False,
                "error": "SUPABASE_AUTH_ERROR",
                "message": "Database authentication failed. Please verify your SUPABASE_KEY."
            }), 401
        else:
            return jsonify({
                "success": False,
                "error": "SUPABASE_SERVICE_ERROR",
                "message": "Database service is temporarily unavailable."
            }), 503

    # 4. Standard check on RuntimeError
    if isinstance(e, RuntimeError):
        msg = str(e)
        if any(kw in msg.lower() for kw in ("supabase is not configured", "supabase_not_configured")):
            return jsonify({
                "success": False,
                "error": "SUPABASE_NOT_CONFIGURED",
                "message": "Database configuration is missing. Please check your environment variables."
            }), 500
        elif any(kw in msg.lower() for kw in ("supabase is not initialized", "supabase client is not initialized")):
            return jsonify({
                "success": False,
                "error": "SUPABASE_AUTH_ERROR",
                "message": "Database client is not initialized. Please verify SUPABASE_URL and SUPABASE_KEY in .env."
            }), 500
        elif any(kw in msg.lower() for kw in ("configuration", "credentials", "api key", "not initialized")):
            return jsonify({
                "success": False,
                "error": "AI_CONFIG_ERROR",
                "message": "AI configuration is unavailable. Please check the server configuration."
            }), 500
        elif any(kw in msg.lower() for kw in ("connection", "network", "reach", "unavailable", "timeout")):
            return jsonify({
                "success": False,
                "error": "NETWORK_ERROR",
                "message": "Unable to reach the service. Check your connection and try again."
            }), 503
        else:
            return jsonify({
                "success": False,
                "error": "SERVER_ERROR",
                "message": "The AI service is temporarily unavailable. Please try again."
            }), 503

    # 5. String-based fallback matches
    msg = str(e).lower()
    if "supabase is not configured" in msg or "supabase_not_configured" in msg:
        return jsonify({
            "success": False,
            "error": "SUPABASE_NOT_CONFIGURED",
            "message": "Database configuration is missing. Please check your environment variables."
        }), 500
    elif any(kw in msg for kw in ("supabase is not initialized", "supabase client is not initialized", "supabase_not_initialized")):
        return jsonify({
            "success": False,
            "error": "SUPABASE_AUTH_ERROR",
            "message": "Database client is not initialized. Please verify SUPABASE_URL and SUPABASE_KEY in .env."
        }), 500
    elif "429" in msg or "resource exhausted" in msg:
        if any(k in msg for k in ("daily", "quota", "free tier", "limit exceeded")):
            return jsonify({
                "success": False,
                "error": "AI_QUOTA_EXCEEDED",
                "message": "Intervia AI is temporarily unavailable because the AI request limit has been reached. Your interview progress has been saved. Please try again shortly."
            }), 429
        return jsonify({
            "success": False,
            "error": "AI_RATE_LIMITED",
            "message": "AI is temporarily busy. Your progress is saved. Try again."
        }), 429
    elif any(kw in msg for kw in ("connection", "network", "reach", "unavailable", "timeout")):
        return jsonify({
            "success": False,
            "error": "NETWORK_ERROR",
            "message": "Unable to reach the service. Check your connection and try again."
        }), 503
    elif any(kw in msg for kw in ("config", "api key", "credentials")):
        return jsonify({
            "success": False,
            "error": "AI_CONFIG_ERROR",
            "message": "AI configuration is unavailable. Please check the server configuration."
        }), 500

    return jsonify({
        "success": False,
        "error": "UNKNOWN_ERROR",
        "message": "Something went wrong while processing your request."
    }), 500




# ==========================================
# RESUME ROUTES
# ==========================================


@app.route("/api/upload-resume", methods=["POST"])
def upload_resume():
    """
    POST /api/upload-resume
    Multipart field: file
    Optional form field: session_id
    """
    if "file" not in request.files:
        return jsonify({"error": "No file part in the request"}), 400

    file = request.files["file"]

    if not file.filename:
        return jsonify({"error": "No selected file"}), 400

    if not file.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Only PDF files are supported"}), 400

    session_id = request.form.get("session_id") or str(uuid.uuid4())

    try:
        file_bytes = file.read()

        if not file_bytes:
            return jsonify({"error": "Uploaded PDF is empty"}), 400

        file_path = supabase_client.upload_resume(
            file_bytes,
            file.filename
        )

        resume_id = supabase_client.insert_resume(
            session_id,
            file_path
        )

        return jsonify({
            "resume_id": resume_id,
            "session_id": session_id,
            "message": "Resume uploaded successfully"
        }), 201

    except Exception as e:
        return handle_route_exception(e, "upload_resume")



@app.route("/api/parse-resume", methods=["POST"])
def parse_resume():
    """
    POST /api/parse-resume
    JSON: {"resume_id": "..."}
    """
    data = request.get_json(silent=True) or {}
    resume_id = data.get("resume_id")

    if not resume_id:
        return jsonify({"error": "resume_id is required"}), 400

    try:
        resume_rec = supabase_client.get_resume(resume_id)
        file_bytes = supabase_client.download_resume(resume_rec["file_path"])

        parse_started = __import__("time").perf_counter()

        raw_text = extract_text_from_pdf(file_bytes)

        if not raw_text:
            return jsonify({
                "error": "No readable text found in PDF"
            }), 400

        print(
            f"Resume text extracted: {len(raw_text)} characters"
        )

        parsed_json = gemini_client.parse_resume(raw_text)

        print(
            "Resume parsing completed in "
            f"{__import__('time').perf_counter() - parse_started:.2f}s"
        )

        supabase_client.update_parsed_resume(
            resume_id,
            parsed_json
        )

        return jsonify(parsed_json), 200

    except Exception as e:
        return handle_route_exception(e, "parse_resume")



@app.route("/api/generate-question-bank", methods=["POST"])
def generate_question_bank():
    """
    POST /api/generate-question-bank
    JSON: {"resume_id": "...", "target_role": "..."}
    """
    data = request.get_json(silent=True) or {}

    resume_id = data.get("resume_id")
    target_role = (data.get("target_role") or "").strip() or None

    if not resume_id:
        return jsonify({"error": "resume_id is required"}), 400

    try:
        resume_rec = supabase_client.get_resume(resume_id)
        parsed_json = resume_rec.get("parsed_json")

        if not parsed_json:
            return jsonify({
                "error": "Resume has not been parsed yet"
            }), 400

        session_id = supabase_client.create_interview_session(
            resume_id=resume_id,
            target_role=target_role
        )

        q_bank = gemini_client.generate_question_bank(
            parsed_json,
            target_role
        )

        questions = q_bank.get("questions", [])

        if not questions:
            return jsonify({
                "error": "Gemini generated an empty question bank"
            }), 500

        supabase_client.insert_questions(
            session_id,
            questions
        )

        return jsonify({
            "session_id": session_id,
            "status": "ready",
            "message": (
                f"Question bank generated with "
                f"{len(questions)} questions"
            )
        }), 201

    except Exception as e:
        return handle_route_exception(e, "generate_question_bank")



# ==========================================
# INTERVIEW ROUTES
# ==========================================

@app.route("/api/interview/start", methods=["POST"])
def start_interview():
    """
    POST /api/interview/start

    JSON:
    {
        "resume_id": "...",
        "session_id": "...",       # optional
        "voice_preference": "male|female",
        "target_role": "..."
    }
    """
    data = request.get_json(silent=True) or {}

    resume_id = data.get("resume_id")
    session_id = data.get("session_id")
    voice_pref = data.get("voice_preference")
    target_role = (data.get("target_role") or "").strip() or None

    if not resume_id and not session_id:
        return jsonify({
            "error": "resume_id or session_id is required"
        }), 400

    if voice_pref not in ("male", "female"):
        return jsonify({
            "error": "voice_preference must be 'male' or 'female'"
        }), 400

    try:
        if not session_id:
            response = (
                supabase_client.supabase
                .table("interview_sessions")
                .select("*")
                .eq("resume_id", resume_id)
                .eq("status", "in_progress")
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )

            if response.data:
                session_id = response.data[0]["id"]
            else:
                session_id = (
                    supabase_client.create_interview_session(
                        resume_id,
                        voice_pref,
                        target_role
                    )
                )

        supabase_client.update_interview_session(
            session_id,
            voice_pref,
            target_role,
            "in_progress"
        )

        active_q = supabase_client.get_active_question(
            session_id
        )

        if not active_q:
            first_q = supabase_client.get_next_pending_question(
                session_id
            )

            if not first_q:
                return jsonify({
                    "error": (
                        "No questions found in question bank "
                        "for this session"
                    )
                }), 404

            supabase_client.update_question_status(
                first_q["id"],
                "active"
            )

            active_q = first_q

        return jsonify({
            "session_id": session_id,
            "question_text": active_q["seed_question"],
            "question_id": active_q["id"],
            "is_followup": False
        }), 200

    except Exception as e:
        return handle_route_exception(e, "start_interview")



@app.route("/api/interview/answer", methods=["POST"])
def submit_answer():
    """
    POST /api/interview/answer

    JSON:
    {
        "session_id": "...",
        "question_bank_id": "...",
        "answer_text": "..."
    }

    Important:
    Follow-up questions are pre-created in transcript with
    answer_text = NULL. The database schema therefore allows
    answer_text to be nullable.
    """
    data = request.get_json(silent=True) or {}

    session_id = data.get("session_id")
    question_bank_id = data.get("question_bank_id")
    answer_text = (data.get("answer_text") or "").strip()

    if not session_id:
        return jsonify({
            "error": "session_id is required"
        }), 400

    if not question_bank_id:
        return jsonify({
            "error": "question_bank_id is required"
        }), 400

    if not answer_text:
        return jsonify({
            "error": "answer_text cannot be empty"
        }), 400

    try:
        # 1. Fetch current question.
        response = (
            supabase_client.supabase
            .table("question_bank")
            .select("*")
            .eq("id", question_bank_id)
            .eq("session_id", session_id)
            .execute()
        )

        if not response.data:
            return jsonify({
                "error": f"Question {question_bank_id} not found"
            }), 404

        active_q = response.data[0]

        # Check if this answer was already fully processed and evaluated
        # (e.g. client disconnected before receiving success response)
        if active_q["status"] == "done":
            # Check if there is a pending (unanswered) follow-up for this question in transcript
            followup_check = (
                supabase_client.supabase
                .table("transcript")
                .select("*")
                .eq("session_id", session_id)
                .eq("question_bank_id", question_bank_id)
                .is_("answer_text", "null")
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
            if followup_check.data:
                return jsonify({
                    "question_text": followup_check.data[0]["question_text"],
                    "question_id": question_bank_id,
                    "is_followup": True
                }), 200

            # Otherwise, look for the active question or the next pending question
            active_next = supabase_client.get_active_question(session_id)
            if not active_next:
                active_next = supabase_client.get_next_pending_question(session_id)
                if active_next:
                    supabase_client.update_question_status(active_next["id"], "active")

            if active_next:
                return jsonify({
                    "question_text": active_next["seed_question"],
                    "question_id": active_next["id"],
                    "is_followup": False
                }), 200

            return jsonify({"session_complete": True}), 200

        # 2. Resume context (minified for token savings)
        session_rec = supabase_client.get_interview_session(session_id)
        resume_rec = supabase_client.get_resume(session_rec["resume_id"])
        resume_context = json.dumps(resume_rec.get("parsed_json") or {}, ensure_ascii=False)

        # 3. Check for existing answered but unevaluated transcript rows.
        # This happens when a previous attempt failed during Gemini evaluation.
        existing_unevaluated = (
            supabase_client.supabase
            .table("transcript")
            .select("*")
            .eq("session_id", session_id)
            .eq("question_bank_id", question_bank_id)
            .not_.is_("answer_text", "null")
            .is_("gemini_evaluation", "null")
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )

        is_followup = False
        q_text = active_q["seed_question"]
        transcript_row_id = None

        if existing_unevaluated.data:
            unevaluated_row = existing_unevaluated.data[0]
            transcript_row_id = unevaluated_row["id"]
            is_followup = unevaluated_row["is_followup"]
            q_text = unevaluated_row["question_text"]
        else:
            # 3b. Normal path: check if we are answering a pre-created follow-up row.
            pending_response = (
                supabase_client.supabase
                .table("transcript")
                .select("*")
                .eq("session_id", session_id)
                .eq("question_bank_id", question_bank_id)
                .is_("answer_text", "null")
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )

            if pending_response.data:
                is_followup = True
                pending_row = pending_response.data[0]
                q_text = pending_row["question_text"]
                transcript_row_id = pending_row["id"]

                # Fill the pending follow-up row.
                (
                    supabase_client.supabase
                    .table("transcript")
                    .update({"answer_text": answer_text})
                    .eq("id", transcript_row_id)
                    .execute()
                )
            else:
                # Initial seed question.
                new_row = supabase_client.insert_transcript_turn(
                    session_id=session_id,
                    question_bank_id=question_bank_id,
                    question_text=q_text,
                    answer_text=answer_text,
                    is_followup=False
                )
                if new_row:
                    transcript_row_id = new_row["id"]

        # 4. Gemini evaluates answer.
        decision_result = gemini_client.decide_followup(
            relevant_resume_snippet=resume_context,
            current_question=q_text,
            answer_text=answer_text,
            topic_question_count=(
                active_q.get("topic_question_count") or 0
            )
        )

        evaluation = decision_result.get("evaluation", "")
        decision = decision_result.get("decision", "NEXT_TOPIC")
        next_question = (decision_result.get("next_question") or "").strip()
        reasoning_tag = decision_result.get("reasoning_tag", "")

        # 5. Save Gemini evaluation.
        if transcript_row_id:
            (
                supabase_client.supabase
                .table("transcript")
                .update({
                    "gemini_evaluation": evaluation,
                    "reasoning_tag": reasoning_tag
                })
                .eq("id", transcript_row_id)
                .execute()
            )

        # 6. Follow-up branch.
        if (
            decision == "CROSS_QUESTION"
            and (active_q.get("topic_question_count") or 0) < 2
            and next_question
        ):
            supabase_client.increment_topic_question_count(question_bank_id)

            # Create the follow-up question first (answer_text stays NULL).
            supabase_client.insert_transcript_turn(
                session_id=session_id,
                question_bank_id=question_bank_id,
                question_text=next_question,
                answer_text=None,
                is_followup=True
            )

            return jsonify({
                "question_text": next_question,
                "question_id": question_bank_id,
                "is_followup": True
            }), 200

        # 7. Move to next topic.
        supabase_client.update_question_status(question_bank_id, "done")

        next_q = supabase_client.get_next_pending_question(session_id)

        if next_q:
            supabase_client.update_question_status(next_q["id"], "active")

            return jsonify({
                "question_text": next_q["seed_question"],
                "question_id": next_q["id"],
                "is_followup": False
            }), 200

        return jsonify({
            "session_complete": True
        }), 200

    except Exception as e:
        return handle_route_exception(e, "submit_answer")



@app.route("/api/interview/end", methods=["POST"])
def end_interview():
    """
    POST /api/interview/end
    JSON: {"session_id": "..."}
    """
    data = request.get_json(silent=True) or {}
    session_id = data.get("session_id")

    if not session_id:
        return jsonify({
            "error": "session_id is required"
        }), 400

    try:
        # Check if feedback report already exists for this session.
        # This prevents duplicate Gemini calls on retries/refreshes.
        existing_report = supabase_client.get_feedback_report(session_id)
        if existing_report:
            report_data = {
                "overall_score": float(existing_report.get("overall_score", 0)),
                "topic_scores": existing_report.get("topic_scores", []),
                "summary_text": existing_report.get("summary_text", ""),
                "report_id": existing_report.get("id")
            }
            return jsonify(report_data), 200

        # Mark session completed.
        session_rec = supabase_client.get_interview_session(session_id)

        supabase_client.update_interview_session(
            session_id=session_id,
            voice_preference=(
                session_rec.get("voice_preference") or ""
            ),
            target_role=(
                session_rec.get("target_role") or ""
            ),
            status="completed"
        )

        transcript_rows = (
            supabase_client.get_session_transcript(
                session_id
            )
        )

        if not transcript_rows:
            return jsonify({
                "error": (
                    "No transcript turns found for this session"
                )
            }), 400

        transcript_data = []

        for row in transcript_rows:
            answer = (row.get("answer_text") or "").strip()

            # Ignore unanswered pre-created follow-ups.
            if not answer:
                continue

            transcript_data.append({
                "question": row["question_text"],
                "answer": answer,
                "is_followup": bool(row["is_followup"]),
                "eval": row.get("gemini_evaluation") or "",
                "reasoning_tag": row.get("reasoning_tag") or ""
            })

        if not transcript_data:
            return jsonify({
                "error": "No answered questions found"
            }), 400

        # Compact representation to save tokens
        transcript_json_str = json.dumps(
            transcript_data,
            ensure_ascii=False
        )

        report_data = gemini_client.generate_final_report(
            transcript_json_str
        )

        report = supabase_client.upsert_feedback_report(
            session_id=session_id,
            overall_score=float(
                report_data.get("overall_score", 0)
            ),
            topic_scores=report_data.get(
                "topic_scores",
                []
            ),
            summary_text=report_data.get(
                "summary_text",
                ""
            )
        )

        if report is not None:
            report_data["report_id"] = report.get("id")

        return jsonify(report_data), 200

    except Exception as e:
        return handle_route_exception(e, "end_interview")



@app.route("/api/interview/report/<session_id>", methods=["GET"])
def get_report(session_id):
    try:
        report = supabase_client.get_feedback_report(
            session_id
        )

        if not report:
            return jsonify({
                "error": (
                    "Feedback report not found for this session"
                )
            }), 404

        return jsonify(report), 200

    except Exception as e:
        return handle_route_exception(e, "get_report")



# ==========================================
# SERVER
# ==========================================

if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5001,
        debug=True
    )