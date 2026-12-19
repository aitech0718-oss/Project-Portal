# Project Portal — Workflow Diagrams

How **Student**, **Supervisor**, **Reviewer**, and **Coordinator** work — and where they meet — shown as simple box diagrams (login → dashboard → actions flow).

---

## Complete project flow (all four pillars)

```mermaid
flowchart TB
  START([Project Portal · Rajalakshmi Engineering College])

  START --> C_LOGIN[Coordinator Login]
  C_LOGIN --> C_DASH[Coordinator Dashboard]
  C_DASH --> C_OPEN[Open team formation, project selection & submissions]
  C_DASH --> C_ALLOC[Assign Supervisor, Internal & optional External Reviewer]
  C_DASH --> C_TEMP[Upload templates]
  C_DASH --> C_SCHED[Schedule Main Reviews 0th–3rd]

  C_OPEN --> S_LOGIN[Student Login]
  C_TEMP --> S_LOGIN
  S_LOGIN --> S_DASH[Student Dashboard]
  S_DASH --> S_TEAM[Create / join team & Finalize Team ID]
  S_TEAM --> S_SELECT[Claim project · locked to team]
  S_DASH --> S_SDG[Submit SDG]
  S_DASH --> S_UPLOAD[Upload Review PDF + attach SDG]
  S_DASH --> S_MON[Upload Monitoring Session PDF]
  S_DASH --> S_PUB[Submit Publications]
  S_DASH --> S_DL[Download templates]

  C_ALLOC --> U_LOGIN[Supervisor Login]
  U_LOGIN --> U_DASH[Supervisor Dashboard]
  U_DASH --> U_VIEW[View assigned teams]
  U_DASH --> U_MON[Schedule Monitoring Sessions & mark separate attendance]
  U_DASH --> U_ATT[Mark Main Review attendance]
  U_DASH --> U_INST[Post instructions]
  U_DASH --> U_MARK[View PDF & enter Supervisor marks]

  C_SCHED --> R_LOGIN[Reviewer Login]
  C_ALLOC --> R_LOGIN
  R_LOGIN --> R_DASH[Reviewer Dashboard]
  R_DASH --> R_TEAMS[View allotted finalized teams]
  R_DASH --> R_ATT[Mark Reviewer attendance]
  R_DASH --> R_MARK[View PDF & enter Internal / External marks]
  R_DASH --> R_REM[Add criterion-wise remarks]

  U_MARK --> C_MARKS[Coordinator · Student Marks]
  R_MARK --> C_MARKS
  S_UPLOAD --> C_MARKS
  S_SDG --> C_MARKS
  S_PUB --> C_MARKS

  C_MARKS --> C_SUP[Supervisor marks column]
  C_MARKS --> C_INT[Internal reviewer marks column]
  C_MARKS --> C_EXT[External reviewer marks column if enabled]
```

---

## 1. Student pillar

```mermaid
flowchart LR
  A[Universal Login<br/>Reg. No. / Email + Password] --> B[Student Dashboard]
  B --> C1[Team Formation<br/>Create / Join / Finalize]
  B --> C2[Claim Project]
  B --> C3[Reviews & Monitoring<br/>Upload PDFs]
  B --> C4[Attendance<br/>Main Review vs Monitoring]
  B --> C5[SDG & Publications]
  B --> C6[Instructions, Tasks & Profile]
```

**Vertical version**

```mermaid
flowchart TB
  A[Student Login<br/>Register Number / Email + Password] --> B[Student Dashboard]
  B --> C[Team Formation<br/>Create team, share code & Finalize]
  C --> D[Available Topics · Select & lock project]
  D --> E[Submit SDG first]
  E --> F[Reviews & Monitoring Sessions]
  F --> G[Upload Review PDF + attach SDG<br/>or Monitoring Session PDF]
  G --> H[Track Main Review & Monitoring Attendance]
  H --> I[Done · visible to Supervisor,<br/>Reviewer & Coordinator]
```

---

## 2. Supervisor pillar

```mermaid
flowchart LR
  A[Universal Login<br/>Faculty Email + Password] --> B[Supervisor Dashboard]
  B --> C1[My Teams]
  B --> C2[Attendance<br/>Main Review & Monitoring]
  B --> C3[Instructions]
  B --> C4[Monitoring Sessions &<br/>Review Schedule]
  B --> C5[Student Submissions &<br/>Supervisor Marks]
  B --> C6[SDG, Publications & Reports]
```

**Vertical version**

```mermaid
flowchart TB
  A[Supervisor Login<br/>Faculty Email + Password] --> B[Supervisor Dashboard]
  B --> C[View supervised teams]
  C --> D[Schedule Monitoring Sessions<br/>Edit / Delete / View uploaded PDFs]
  D --> E[Mark separate Monitoring &<br/>Main Review Attendance]
  E --> F[Reviews & Submissions]
  F --> G[View student Review PDF + SDG]
  G --> H[Enter Supervisor Marks & publish]
  H --> I[Export Attendance & Marks Reports]
```

---

## 3. Reviewer pillar

```mermaid
flowchart LR
  A[Universal Login<br/>Faculty Email + Password] --> B[Reviewer Dashboard]
  B --> C1[Allotted Finalized Teams]
  B --> C2[Attendance<br/>Main Review & Monitoring Logs]
  B --> C3[Review Schedule]
  B --> C4[Mark Entry<br/>0th / 1st / 2nd / 3rd]
  B --> C5[Student Submissions & Remarks]
  B --> C6[History, SDG & Reports]
```

**Vertical version**

```mermaid
flowchart TB
  A[Reviewer Login<br/>Faculty Email + Password] --> B{Assigned Role on Team}
  B -->|Internal Reviewer| C[Internal Reviewer Evaluation]
  B -->|External Reviewer · if enabled| D[External Reviewer Evaluation]
  C --> E[Mark Entry · Choose 0th / 1st / 2nd / 3rd]
  D --> E
  E --> F[Verify uploaded Review PDF + SDG]
  F --> G[Enter criterion-wise marks + remarks]
  G --> H[Marks appear on Coordinator Student Marks]
  H --> I[Internal Reviewer column]
  H --> J[External Reviewer column]
```

---

## 4. Coordinator pillar

```mermaid
flowchart LR
  A[Universal Login<br/>Coordinator Email + Password] --> B[Coordinator Dashboard]
  B --> C1[Portal & System Settings]
  B --> C2[Students, Faculty & Teams]
  B --> C3[Supervisor & Reviewer Allocation]
  B --> C4[Reviews & Monitoring Switch]
  B --> C5[Student Marks & Audit]
  B --> C6[Bulk Import / Export & Reports]
```

**Vertical version**

```mermaid
flowchart TB
  A[Coordinator Login<br/>Coordinator Email + Password] --> B[Coordinator Dashboard]
  B --> C[Open Team Formation, Project Selection<br/>& Upload Templates]
  C --> D[Students finalize teams & claim projects]
  D --> E[Assign separate Supervisor & Internal Reviewer<br/>+ optional External Reviewer]
  E --> F[Schedule Main Reviews 0th–3rd<br/>& view synced Monitoring Sessions]
  F --> G[Student Marks page · Team & Roll No order]
  G --> H[Supervisor marks]
  G --> I[Internal reviewer marks]
  G --> J[External reviewer marks]
  F --> K[Marks Audit, Finalization & Bulk CSV/PDF Export]
```

---

## Where the four pillars meet (interconnection)

```mermaid
flowchart TB
  subgraph STUDENT
    S1[Finalize team & claim project]
    S2[Upload Review PDF + SDG]
    S3[Monitoring Session PDF & Publications]
  end

  subgraph SUPERVISOR
    U1[Monitoring Sessions & Attendance]
    U2[Supervisor marks]
    U3[Instructions]
  end

  subgraph REVIEWER
    R1[Reviewer Attendance]
    R2[Internal / External marks]
    R3[Criterion-wise remarks]
  end

  subgraph COORDINATOR
    C1[Portal settings, templates & schedule]
    C2[Separate panel allocation]
    C3[Student Marks, Audit & Reports]
  end

  C1 --> S1
  C1 --> S2
  C2 --> U1
  C2 --> R1
  S1 --> U1
  S1 --> C3
  S2 --> U2
  S2 --> R2
  S2 --> C3
  S3 --> U1
  S3 --> C3
  U2 --> C3
  R2 --> C3
  R3 --> S2
```

---

## Marks meeting point (Coordinator view)

```mermaid
flowchart LR
  A[Supervisor enters marks] --> D[Coordinator Student Marks]
  B[Internal Reviewer enters<br/>INTERNAL marks] --> D
  C[External Reviewer enters<br/>EXTERNAL marks if enabled] --> D
  D --> E[Supervisor column]
  D --> F[Internal reviewer column]
  D --> G[External reviewer column]
```

**Mark fields**

| Review | Fields | Max |
|--------|--------|-----|
| **0th** | Novelty · Abstract · SDG | 25 |
| **1st / 2nd / 3rd** | Feasibility · Proposed Methodology · Background · Literature Survey · Reference Paper | 50 (10 each) |

---

## One story top to bottom

```mermaid
flowchart TB
  A[1. Coordinator opens portal,<br/>team formation & uploads templates] --> B[2. Students form & finalize teams,<br/>then claim a locked project]
  B --> C[3. Coordinator assigns separate<br/>Supervisor & Reviewer panel]
  C --> D[4. Supervisor runs Monitoring Sessions<br/>& Coordinator schedules Main Reviews]
  D --> E[5. Student submits SDG & uploads<br/>Review / Monitoring PDFs]
  E --> F[6. Supervisor & Reviewer mark attendance,<br/>verify PDFs & enter marks]
  F --> G[7. Student submits Publications<br/>& views published marks/remarks]
  G --> H[8. Coordinator audits all marks<br/>and exports CSV/PDF reports]
```

---

## Login cheatsheet

Universal login with **Email / Register Number + Password** (faculty with multiple roles can switch portals after login):

| Pillar | Login Identifier | Notes |
|--------|------------------|-------|
| Student | Register Number or Institutional Email | e.g. `2116241001140` |
| Supervisor | Faculty Email | Assigned as Supervisor on teams |
| Reviewer | Faculty Email | Assigned as Internal (or External) Reviewer |
| Coordinator | Coordinator Email | Portal administration & scheduling |

---

## Tech & run locally

| Layer | Stack |
|-------|-------|
| Frontend | React + Vite + TypeScript + Tailwind CSS + Recharts + Lucide Icons |
| Backend | Supabase (PostgreSQL, Auth, RLS, Storage, Edge Functions) |
| PWA | Installable Progressive Web App with update prompts |
| Hosting | Vercel |

```bash
npm install
cp .env.example .env
npm run dev
```

Push Supabase database migrations (`supabase/migrations/0001` through `0050`):

```bash
npx supabase db push --linked --yes
```

> Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env` files.

---

## License

MIT
