# Intervia

AI-powered interview simulator that analyzes resumes, generates personalized questions, conducts adaptive interviews, and provides AI-driven feedback.

## Features

- Resume based interview questions
- Technical and behavioral questions
- Adaptive follow-up questions
- AI powered interview evaluation
- Performance scoring and feedback
- Supabase database and storage
- Gemini-powered AI pipeline
- Clean, responsive web interface

## Tech Stack

**Frontend**
- HTML5
- CSS3
- JavaScript

**Backend**
- Python
- Flask
- REST APIs

**AI**
- Google Gemini API
- Resume parsing
- Question generation
- Adaptive follow-ups
- Interview evaluation

**Database & Storage**
- Supabase

**Other**
- PyPDF

## How It Works

```text
Resume Upload
      ↓
Resume Parsing
      ↓
Personalized Question Generation
      ↓
Adaptive Interview
      ↓
Follow-up Questions
      ↓
AI Evaluation
      ↓
Performance Report
```

## Project Structure

```text
Intervia/
│
├── static/
│   ├── app.js
│   └── style.css
│
├── app.py
├── gemini_client.py
├── supabase_client.py
├── supabase_schema.sql
├── index.html
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/sahaiatherva01/Intervia.git
cd Intervia
```

### 2. Create a virtual environment

```bash
python -m venv venv
source venv/bin/activate
```

For Windows:

```bash
venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

Create a `.env` file in the project root:

```env
GEMINI_API_KEY=your_gemini_api_key
SUPABASE_URL=your_supabase_project_url
SUPABASE_KEY=your_supabase_key
```

Never commit `.env` or expose API keys publicly.

### 5. Configure Supabase

Run the SQL commands from `supabase_schema.sql` and configure the required Supabase Storage bucket.

### 6. Run the application

```bash
python app.py
```

Open:

```text
http://127.0.0.1:5001
```

## AI Pipeline

Intervia is designed to reduce unnecessary AI requests:

- Resume information is extracted in a structured format.
- Initial interview questions are generated as a question bank.
- Follow-up questions are generated only when deeper probing is required.
- Final evaluation is generated from the completed interview context.
- Temporary Gemini rate-limit errors are handled with controlled retries.

## Security

- API keys are stored in environment variables.
- `.env` is excluded from Git.
- Credentials are never hard-coded.
- Internal API errors and sensitive information are not exposed to users.

## Future Improvements

- Voice-based interview mode
- Interview history and analytics
- Multiple interview modes
- Candidate benchmarking
- Advanced performance insights
