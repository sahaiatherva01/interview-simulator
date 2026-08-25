import json
import os
import time

from dotenv import load_dotenv
from google import genai
from google.genai import types


load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

# Fast/light model for resume parsing; stronger Flash models are used
# for interview reasoning where they provide more value.
PARSER_MODEL = "gemini-3.5-flash-lite"
DEFAULT_MODEL = "gemini-3.6-flash"
FALLBACK_MODEL = "gemini-3.5-flash"

_client = None

if GEMINI_API_KEY and not GEMINI_API_KEY.startswith("your_"):
    try:
        _client = genai.Client(api_key=GEMINI_API_KEY)
    except Exception as e:
        print(f"WARNING: Could not initialize Gemini client: {e}")
else:
    print(
        "WARNING: GEMINI_API_KEY is missing or still a placeholder. "
        "AI operations will fail."
    )


def is_configured() -> bool:
    return _client is not None


def _is_retryable_error(error: Exception) -> bool:
    message = str(error).lower()
    return any(
        marker in message
        for marker in (
            "503",
            "unavailable",
            "service unavailable",
            "429",
            "resource exhausted",
            "rate limit",
            "temporarily",
        )
    )


def _generate_json(
    prompt: str,
    *,
    model: str = DEFAULT_MODEL,
    thinking_level: str = "low",
    max_output_tokens: int = 1600,
    allow_fallback: bool = True,
) -> dict:
    """Generate strict JSON with low-latency Gemini settings."""
    if _client is None:
        raise RuntimeError(
            "Gemini is not initialized. Add a valid GEMINI_API_KEY "
            "to .env and restart Flask."
        )

    models_to_try = [model]

    if allow_fallback:
        for fallback in (DEFAULT_MODEL, FALLBACK_MODEL):
            if fallback not in models_to_try:
                models_to_try.append(fallback)

    last_error = None

    for model_name in models_to_try:
        # At most one short retry per model. This prevents the UI from
        # hanging for a long time when Google's service is overloaded.
        for attempt in range(2):
            try:
                print(
                    f"Gemini request: model={model_name}, "
                    f"attempt={attempt + 1}/2"
                )

                response = _client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        thinking_config=types.ThinkingConfig(
                            thinking_level=thinking_level
                        ),
                        max_output_tokens=max_output_tokens,
                    ),
                )

                text = (response.text or "").strip()

                if not text:
                    raise RuntimeError("Gemini returned an empty response.")

                if text.startswith("```"):
                    lines = text.splitlines()
                    if lines and lines[0].startswith("```"):
                        lines = lines[1:]
                    if lines and lines[-1].startswith("```"):
                        lines = lines[:-1]
                    text = "\n".join(lines).strip()

                try:
                    return json.loads(text)
                except json.JSONDecodeError as e:
                    raise RuntimeError(
                        f"Gemini returned invalid JSON: {text[:500]}"
                    ) from e

            except Exception as e:
                last_error = e
                print(f"Gemini error using {model_name}: {e}")

                if not _is_retryable_error(e) or attempt == 1:
                    break

                # Short exponential backoff: 1 second only for local UX.
                print("Temporary Gemini error. Retrying in 1s...")
                time.sleep(1)

        if model_name != models_to_try[-1]:
            print(f"Trying Gemini fallback model after {model_name}...")

    raise RuntimeError(f"Gemini request failed: {last_error}")


# ==========================================
# RESUME PARSING
# ==========================================

def parse_resume(resume_text: str) -> dict:
    """
    Fast resume parsing.

    Uses Gemini 3.5 Flash-Lite with minimal thinking and a compact prompt.
    The Flask layer also limits the amount of PDF text sent here.
    """
    # Keep enough content for normal 1-4 page resumes while avoiding
    # unnecessarily huge prompts.
    resume_text = (resume_text or "").strip()
    if len(resume_text) > 24000:
        resume_text = resume_text[:24000]

    prompt = f"""
Extract structured information from this resume.

Rules:
- JSON only.
- Do not invent information.
- Missing sections must be [].
- Preserve project names and technologies exactly.
- Keep descriptions concise.

RESUME:
{resume_text}

Return exactly:
{{
  "skills": ["..."],
  "projects": [
    {{
      "name": "...",
      "description": "...",
      "tech_stack": ["..."]
    }}
  ],
  "experience": [
    {{
      "role": "...",
      "org": "...",
      "summary": "..."
    }}
  ],
  "education": [
    {{
      "degree": "...",
      "institution": "..."
    }}
  ]
}}
"""

    return _generate_json(
        prompt,
        model=PARSER_MODEL,
        thinking_level="minimal",
        max_output_tokens=1200,
        allow_fallback=True,
    )


# ==========================================
# QUESTION BANK
# ==========================================

def generate_question_bank(
    parsed_json: dict,
    target_role: str = None
) -> dict:

    role = target_role or "Not specified"

    prompt = f"""
You are an experienced technical interviewer.

Create 8-10 interview questions using the candidate's resume.

Priorities:
1. Specific projects from the resume.
2. Specific technologies actually listed.
3. Experience and implementation decisions.
4. Technical depth.
5. Behavioral questions.
6. Target role alignment.

Avoid generic questions when resume-specific questions are possible.

Candidate resume data:
{json.dumps(parsed_json, ensure_ascii=False)}

Target role / job description:
{role}

Return JSON only:
{{
  "questions": [
    {{
      "question": "...",
      "source_tag": "resume:<project_or_skill>",
      "difficulty": "easy|medium|hard",
      "topic": "..."
    }}
  ]
}}
"""

    result = _generate_json(
        prompt,
        model=DEFAULT_MODEL,
        thinking_level="low",
        max_output_tokens=1800,
    )

    questions = result.get("questions", [])
    normalized = []

    for q in questions:
        if not isinstance(q, dict):
            continue

        question = str(q.get("question", "")).strip()
        if not question:
            continue

        normalized.append({
            "question": question,
            "source_tag": (
                str(q.get("source_tag", "generic")).strip()
                or "generic"
            ),
            "difficulty": (
                str(q.get("difficulty", "medium")).strip()
                or "medium"
            ),
            "topic": (
                str(q.get("topic", "general")).strip()
                or "general"
            ),
        })

    if not normalized:
        raise RuntimeError(
            "Gemini did not generate any usable interview questions."
        )

    return {"questions": normalized[:10]}


# ==========================================
# LIVE FOLLOW-UP DECISION
# ==========================================

def decide_followup(
    relevant_resume_snippet: str,
    current_question: str,
    answer_text: str,
    topic_question_count: int
) -> dict:

    prompt = f"""
You are conducting a live technical interview.

Decide:
- CROSS_QUESTION: probe deeper on the same topic.
- NEXT_TOPIC: move to the next topic.

Rules:
- Maximum 2 cross-questions for one topic.
- Only probe when the answer genuinely warrants it.
- Probe vague claims, missing implementation details, tradeoffs,
  contradictions, weak reasoning, or unsupported resume claims.
- Do not punish concise but technically complete answers.
- Do not invent facts.

Resume context:
{relevant_resume_snippet}

Current question:
{current_question}

Candidate answer:
{answer_text}

Cross-questions already asked:
{topic_question_count}

Return JSON only:
{{
  "evaluation": "1-2 sentence internal evaluation",
  "decision": "CROSS_QUESTION" or "NEXT_TOPIC",
  "next_question": "follow-up question if CROSS_QUESTION, otherwise empty string",
  "reasoning_tag": "short reason"
}}
"""

    result = _generate_json(
        prompt,
        model=DEFAULT_MODEL,
        thinking_level="low",
        max_output_tokens=600,
    )

    decision = result.get("decision", "NEXT_TOPIC")
    if decision not in ("CROSS_QUESTION", "NEXT_TOPIC"):
        decision = "NEXT_TOPIC"

    return {
        "evaluation": str(result.get("evaluation", "")).strip(),
        "decision": decision,
        "next_question": str(result.get("next_question", "")).strip(),
        "reasoning_tag": str(result.get("reasoning_tag", "")).strip(),
    }


# ==========================================
# FINAL REPORT
# ==========================================

def generate_final_report(full_transcript_json: str) -> dict:

    prompt = f"""
You are a senior technical interviewer evaluating a completed
mock interview.

Score the candidate from 1-10.

Evaluate:
- Technical knowledge
- Accuracy
- Depth
- Communication
- Problem solving
- Resume credibility
- Ability to explain implementation decisions
- Handling of follow-up questions

Use evidence from the candidate's actual answers.
Do not invent evidence.

FULL TRANSCRIPT:
{full_transcript_json}

Return JSON only:
{{
  "overall_score": 0,
  "topic_scores": [
    {{
      "topic": "...",
      "score": 0,
      "evidence_excerpt": "...",
      "justification": "..."
    }}
  ],
  "summary_text": "3-5 sentence constructive summary"
}}
"""

    result = _generate_json(
        prompt,
        model=DEFAULT_MODEL,
        thinking_level="low",
        max_output_tokens=1800,
    )

    try:
        overall_score = float(result.get("overall_score", 0))
    except (TypeError, ValueError):
        overall_score = 0.0

    overall_score = max(0.0, min(10.0, overall_score))

    topics = []

    for topic in result.get("topic_scores", []):
        if not isinstance(topic, dict):
            continue

        try:
            score = float(topic.get("score", 0))
        except (TypeError, ValueError):
            score = 0.0

        topics.append({
            "topic": str(topic.get("topic", "General")),
            "score": max(0.0, min(10.0, score)),
            "evidence_excerpt": str(topic.get("evidence_excerpt", "")),
            "justification": str(topic.get("justification", "")),
        })

    return {
        "overall_score": overall_score,
        "topic_scores": topics,
        "summary_text": str(result.get("summary_text", "")),
    }