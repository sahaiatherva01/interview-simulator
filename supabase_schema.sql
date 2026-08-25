-- =========================================================
-- IntervAI - Supabase schema / repair script
-- Run this in Supabase SQL Editor.
-- =========================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------
-- Tables
-- ---------------------------------------------------------

create table if not exists public.resumes (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null,
    file_path text not null,
    parsed_json jsonb,
    created_at timestamptz default now()
);

create table if not exists public.interview_sessions (
    id uuid primary key default gen_random_uuid(),
    resume_id uuid references public.resumes(id) on delete cascade,
    voice_preference text check (
        voice_preference in ('male', 'female')
    ),
    target_role text,
    status text check (
        status in ('in_progress', 'completed')
    ) default 'in_progress',
    created_at timestamptz default now(),
    completed_at timestamptz
);

create table if not exists public.question_bank (
    id uuid primary key default gen_random_uuid(),
    session_id uuid references public.interview_sessions(id)
        on delete cascade,
    seed_question text not null,
    source_tag text,
    topic_question_count int default 0,
    status text check (
        status in ('pending', 'active', 'done')
    ) default 'pending',
    order_index int
);

create table if not exists public.transcript (
    id uuid primary key default gen_random_uuid(),
    session_id uuid references public.interview_sessions(id)
        on delete cascade,
    question_bank_id uuid references public.question_bank(id)
        on delete cascade,
    question_text text not null,

    -- IMPORTANT:
    -- NULL is required for a follow-up question that has been
    -- created but has not yet been answered.
    answer_text text null,

    is_followup boolean default false,
    gemini_evaluation text,
    reasoning_tag text,
    created_at timestamptz default now()
);

create table if not exists public.feedback_report (
    id uuid primary key default gen_random_uuid(),
    session_id uuid references public.interview_sessions(id)
        on delete cascade unique,
    overall_score numeric,
    topic_scores jsonb,
    summary_text text,
    created_at timestamptz default now()
);

-- ---------------------------------------------------------
-- Repair existing database
-- ---------------------------------------------------------

alter table public.transcript
alter column answer_text drop not null;

-- Ensure the unique constraint needed by the upsert exists.
create unique index if not exists
feedback_report_session_id_unique
on public.feedback_report(session_id);

-- Ask PostgREST to reload the schema cache.
notify pgrst, 'reload schema';


-- =========================================================
-- STORAGE
-- =========================================================
-- Create this bucket manually from:
-- Supabase Dashboard -> Storage -> New Bucket
--
-- Bucket name:
-- resumes
--
-- Recommended for this backend:
-- Private bucket
--
-- The Flask backend should use the Supabase SERVICE ROLE key.
-- Never expose that key in frontend JavaScript.
-- =========================================================


-- =========================================================
-- OPTIONAL RLS RESET FOR LOCAL DEVELOPMENT
-- =========================================================
-- If you use the SERVICE ROLE key in Flask, service-role
-- requests bypass normal RLS policies.
--
-- If you instead use an ANON key, you must create proper
-- RLS policies for every table and storage operation.
-- =========================================================
