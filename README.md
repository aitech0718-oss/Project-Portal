# Project Allotment Portal

A production-quality academic Project Allotment Portal built with **React, Vite, TypeScript, Tailwind CSS, and Supabase** (PostgreSQL, Auth, Row Level Security, Storage, and Edge Functions).

## Portal Roles (4 Roles Only)

1. **Student** (`/student/*`) — Team ID + Register Number login, project browsing & atomic claiming, PDF review uploads, SDG mapping, publications, templates, tasks, meetings, team discussions, and review remarks.
2. **Supervisor** (`/supervisor/*`) — Faculty email login, supervised team management, daily attendance, team instructions with attachments, submission previews, Supervisor Marks, Internal Reviewer Marks (when assigned), SDG/publications tracking, and CSV/PDF reports.
3. **Reviewer** (`/reviewer/*`) — Internal (faculty) and External reviewer login, allotted/section teams, 0th–3rd review evaluation (`25` max for 0th review; `50` max for 1st–3rd reviews), criterion-wise remarks, evaluation history, and reports.
4. **Coordinator** (`/coordinator/*`) — Academic portal management: portal open/close & deadlines, student/team/faculty/project management, supervisor & reviewer allocations, review scheduling, marks audit & finalization, bulk CSV import/export, notifications, and activity logs.

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and supply your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

> Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env` files.

### 3. Run Supabase SQL Migrations

Execute the SQL migration files in order inside your Supabase SQL Editor (or via Supabase CLI `supabase db push`):

1. `supabase/migrations/001_schema.sql` — Relational tables, constraints, indexes, and default `review_criteria`.
2. `supabase/migrations/002_functions_and_rules.sql` — Authorization helpers, `claim_project()` atomic RPC, marks validation trigger, and reviewer conflict prevention.
3. `supabase/migrations/003_rls_and_storage.sql` — Row Level Security policies for all 4 roles and private Storage buckets (`review-submissions`, `publication-proofs`, `sdg-documents`, `templates`, `instruction-attachments`, `support-attachments`).
4. `supabase/migrations/004_seed.sql` — Initial academic year, portal settings, sample projects, and review schedules.

### 4. Deploy Edge Functions

Deploy the server-side `student-login` Edge Function (uses `SUPABASE_SERVICE_ROLE_KEY` securely on the server):

```bash
supabase functions deploy student-login
```

### 5. Run Locally & Build

```bash
npm run dev
npm run build
```
