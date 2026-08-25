# IntervAI — AI Resume-Based Interview Simulator

IntervAI is a resume-driven mock interview application built with a
minimal stack:

- Frontend: HTML5, CSS3, vanilla JavaScript
- Backend: Python + Flask
- Database / Storage: Supabase
- AI: Google Gemini API
- Speech-to-Text: Browser Speech Recognition API
- Text-to-Speech: Browser Speech Synthesis API

## Current backend fixes

This updated version fixes the issues encountered during local testing:

1. Gemini 1.5 Flash is no longer used.
2. The old `google-generativeai` SDK is replaced with `google-genai`.
3. `transcript.answer_text` is explicitly nullable because follow-up
   questions are inserted before their answers exist.
4. Empty candidate answers are rejected before database insertion.
5. Supabase configuration is validated cleanly.
6. The backend includes `/api/health`.
7. The server consistently runs on port `5001`.
8. The follow-up transcript flow is preserved.

## 1. Supabase setup

Open Supabase Dashboard → SQL Editor.

Run:

```sql
-- Paste the contents of supabase_schema.sql
```

The most important repair is:

```sql
ALTER TABLE public.transcript
ALTER COLUMN answer_text DROP NOT NULL;
```

Create a Storage bucket named:

```text
resumes
```

For this local Flask MVP, keep the bucket private and use the
Supabase service-role key only on the backend.

## 2. Environment

Create `.env` beside `app.py`:

```env
GEMINI_API_KEY=your_real_gemini_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your_real_supabase_service_role_key
```

Do not put the Supabase service-role key in HTML or JavaScript.

## 3. Install dependencies

Recommended:

```bash
python3 -m pip install -r requirements.txt
```

If an old Gemini SDK is installed:

```bash
python3 -m pip uninstall google-generativeai -y
python3 -m pip install -U google-genai
```

## 4. Start Flask

```bash
python3 app.py
```

Expected:

```text
http://127.0.0.1:5001
```

## 5. Health check

Open:

```text
http://127.0.0.1:5001/api/health
```

Expected:

```json
{
  "status": "ok",
  "supabase_configured": true,
  "gemini_configured": true
}
```

## 6. Interview flow

```text
Upload Resume
      ↓
Supabase Storage
      ↓
PDF text extraction
      ↓
Gemini resume parsing
      ↓
Create interview session
      ↓
Generate 8–10 questions
      ↓
Start interview
      ↓
Speech-to-text answer
      ↓
Gemini evaluates answer
      ↓
 ┌───────────────┐
 │               │
Follow-up     Next Topic
 │               │
 ↓               ↓
Transcript    Next Question
row with NULL
answer first
 │
 ↓
Candidate answers
 │
 ↓
Update answer_text
      ↓
Complete interview
      ↓
Gemini final report
      ↓
Supabase feedback_report
```

## Important database behavior

A follow-up question is stored before the candidate answers it.

Therefore:

```text
question_text = "Explain the tradeoff..."
answer_text   = NULL
is_followup   = true
```

After the candidate answers:

```text
answer_text = "The tradeoff was..."
```

This is why `answer_text` must be nullable.

## Gemini model

The backend currently uses:

```text
gemini-3.7-flash
```

Change `MODEL_NAME` in `gemini_client.py` if you intentionally want
another current Gemini model.

## Security

Never commit:

```text
.env
```

Never put:

```text
SUPABASE_KEY
```

inside frontend JavaScript when that value is the service-role key.

If a real API key was accidentally exposed in a screenshot, terminal,
Git commit, or public repository, rotate/revoke that key and create a
new one.

## Existing frontend

Keep your current `index.html`, `static/style.css`, and
`static/app.js` unless you need frontend-specific changes.

The updated backend preserves the API route names already used by the
application.
