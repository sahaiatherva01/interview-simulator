# IntervAI

**AI-powered interview simulator** that analyzes resumes, generates personalized questions, conducts adaptive interviews, and delivers AI-driven feedback — helping candidates practice and improve before the real thing.

---

##  Features

- 📄 **Resume-based interview questions** — tailored to the candidate's actual background
- 💻 **Technical & behavioral questions** — covers both skill assessment and soft-skill evaluation
- 🔄 **Adaptive follow-up questions** — probes deeper based on prior answers
- 🤖 **AI-powered interview evaluation** — objective, consistent feedback
- 📊 **Performance scoring and feedback** — clear, actionable results
- 🗄️ **Supabase database and storage** — reliable backend infrastructure
- ⚡ **Gemini-powered AI pipeline** — efficient, request-conscious design
- 🎨 **Clean, responsive web interface** — smooth experience across devices

---

##  Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | HTML5, CSS3, JavaScript |
| **Backend** | Python, Flask, REST APIs |
| **AI** | Google Gemini API, Resume Parsing, Question Generation, Adaptive Follow-ups, Interview Evaluation |
| **Database & Storage** | Supabase |
| **Other** | PyPDF |

---

##  How It Works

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

---

##  Project Structure

```text
IntervAI/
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

---

##  Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/sahaiatherva01/IntervAI.git
cd IntervAI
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

> ⚠️ Never commit `.env` or expose API keys publicly.

### 5. Configure Supabase

Run the SQL commands from `supabase_schema.sql` and configure the required Supabase Storage bucket.

### 6. Run the application

```bash
python app.py
```

Then open:

```text
http://127.0.0.1:5001
```

---

##  AI Pipeline

IntervAI is designed to minimize unnecessary AI requests:

- Resume information is extracted in a structured format.
- Initial interview questions are generated as a question bank upfront.
- Follow-up questions are generated only when deeper probing is required.
- Final evaluation is generated once from the complete interview context.
- Temporary Gemini rate-limit errors are handled with controlled retries.

---

##  Security

- API keys are stored in environment variables.
- `.env` is excluded from Git via `.gitignore`.
- Credentials are never hard-coded.
- Internal API errors and sensitive information are not exposed to end users.

---

##  Future Improvements

- 📈 Interview history and analytics
- 🎯 Multiple interview modes
- 🏆 Candidate benchmarking
- 🔍 Advanced performance insights

---

<p align="center">Built with ❤️ by <a href="https://github.com/sahaiatherva01">Sarthak Sahai</a></p>
