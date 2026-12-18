// Local interactive fallback client used ONLY when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// are not configured in .env. When Supabase credentials are supplied, the real Supabase client is used.

import type { Session, User, SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, any>;

const STORAGE_KEY = 'pap_local_sandbox_db_v1';
const SESSION_KEY = 'pap_local_sandbox_session_v1';

const blobUrlMap = new Map<string, string>();

function createInitialDb(): Record<string, Row[]> {
  const now = new Date().toISOString();
  const d = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

  return {
    academic_years: [
      { id: 'ay-2026', name: '2026-2027', is_current: true, start_date: '2026-07-01', end_date: '2027-05-31', created_at: now },
    ],
    academic_settings: [
      {
        id: 'set-1',
        academic_year_id: 'ay-2026',
        portal_open: true,
        project_selection_open: true,
        project_selection_start: new Date(Date.now() - 7 * 86400000).toISOString(),
        project_selection_end: new Date(Date.now() + 60 * 86400000).toISOString(),
        submission_open: true,
        submission_deadline: new Date(Date.now() + 90 * 86400000).toISOString(),
        max_team_size: 4,
        allow_exclusive_projects: true,
        review_0_max: 25,
        review_1_max: 50,
        review_2_max: 50,
        review_3_max: 50,
        updated_at: now,
      },
    ],
    profiles: [
      { id: 'u-stu-1', full_name: 'Aarav Sharma', email: 'aarav.21cs001@university.edu', department: 'CSE', phone: '+91 98765 43210', created_at: now, updated_at: now },
      { id: 'u-stu-2', full_name: 'Diya Nair', email: 'diya.21cs002@university.edu', department: 'CSE', created_at: now, updated_at: now },
      { id: 'u-stu-3', full_name: 'Rohan Verma', email: 'rohan.21cs003@university.edu', department: 'CSE', created_at: now, updated_at: now },
      { id: 'u-sup-1', full_name: 'Dr. Meera Iyer', email: 'meera.iyer@university.edu', department: 'CSE', designation: 'Associate Professor', created_at: now, updated_at: now },
      { id: 'u-rev-1', full_name: 'Dr. Karthik Subramanian', email: 'reviewer1@external.edu', department: 'AI & Data Science', designation: 'External Panelist', created_at: now, updated_at: now },
      { id: 'u-coord-1', full_name: 'Prof. Ananya Deshmukh', email: 'coordinator@university.edu', department: 'CSE', designation: 'Academic Project Coordinator', created_at: now, updated_at: now },
    ],
    user_roles: [
      { id: 'ur-1', user_id: 'u-stu-1', role: 'student', is_active: true, created_at: now },
      { id: 'ur-2', user_id: 'u-stu-2', role: 'student', is_active: true, created_at: now },
      { id: 'ur-3', user_id: 'u-stu-3', role: 'student', is_active: true, created_at: now },
      { id: 'ur-4', user_id: 'u-sup-1', role: 'supervisor', is_active: true, created_at: now },
      { id: 'ur-5', user_id: 'u-sup-1', role: 'reviewer', is_active: true, created_at: now },
      { id: 'ur-6', user_id: 'u-rev-1', role: 'reviewer', is_active: true, created_at: now },
      { id: 'ur-7', user_id: 'u-coord-1', role: 'coordinator', is_active: true, created_at: now },
    ],
    students: [
      { id: 's-1', user_id: 'u-stu-1', register_number: '21CS001', department: 'CSE', year: 4, semester: 8, section: 'A', batch: '2023-2027', created_at: now },
      { id: 's-2', user_id: 'u-stu-2', register_number: '21CS002', department: 'CSE', year: 4, semester: 8, section: 'A', batch: '2023-2027', created_at: now },
      { id: 's-3', user_id: 'u-stu-3', register_number: '21CS003', department: 'CSE', year: 4, semester: 8, section: 'A', batch: '2023-2027', created_at: now },
    ],
    faculty: [
      { id: 'f-1', user_id: 'u-sup-1', employee_id: 'FAC-101', department: 'CSE', designation: 'Associate Professor', max_teams: 5, is_internal_reviewer_eligible: true, created_at: now },
    ],
    coordinators: [
      { id: 'c-1', user_id: 'u-coord-1', department: 'CSE', office_location: 'Academic Block A — Room 204', created_at: now },
    ],
    reviewer_accounts: [
      { id: 'ra-1', user_id: 'u-rev-1', reviewer_code: 'REV-EXT-01', reviewer_type: 'external', external_label: 'Reviewer 1', assigned_sections: ['A', 'B'], organization: 'National Institute of Technology', created_at: now },
      { id: 'ra-2', user_id: 'u-sup-1', reviewer_code: 'REV-INT-101', reviewer_type: 'internal', assigned_sections: ['A'], organization: 'Department of CSE', created_at: now },
    ],
    teams: [
      { id: 't-1', team_code: 'TEAM-2026-001', team_name: 'Quantum Ledger Squad', department: 'CSE', section: 'A', academic_year_id: 'ay-2026', status: 'active', created_at: now },
      { id: 't-2', team_code: 'TEAM-2026-002', team_name: 'GreenSense IoT', department: 'CSE', section: 'A', academic_year_id: 'ay-2026', status: 'active', created_at: now },
    ],
    team_members: [
      { id: 'tm-1', team_id: 't-1', student_id: 's-1', is_leader: true, joined_at: now },
      { id: 'tm-2', team_id: 't-1', student_id: 's-2', is_leader: false, joined_at: now },
      { id: 'tm-3', team_id: 't-2', student_id: 's-3', is_leader: true, joined_at: now },
    ],
    projects: [
      { id: 'p-1', project_code: 'PRJ-2026-001', title: 'Zero-Knowledge Credential Verification for Campus Access', description: 'Privacy-preserving academic credential verification using zero-knowledge proofs and verifiable credentials.', abstract: 'Implements zk-SNARKs for verifying student enrollment and clearance without exposing underlying PII.', domain: 'Cybersecurity & Privacy', sdg_goal: 'SDG 9: Industry, Innovation and Infrastructure', is_exclusive: true, max_teams: 1, status: 'available', academic_year_id: 'ay-2026', created_at: now, updated_at: now },
      { id: 'p-2', project_code: 'PRJ-2026-002', title: 'Low-Power LoRaWAN Soil Telemetry for Campus Greenhouses', description: 'IoT sensor mesh monitoring moisture, pH, and temperature across sustainable campus greenhouses.', abstract: 'Combines ESP32-LoRa nodes with solar harvesting and predictive irrigation scheduling.', domain: 'IoT & Embedded Systems', sdg_goal: 'SDG 13: Climate Action', is_exclusive: true, max_teams: 1, status: 'claimed', academic_year_id: 'ay-2026', created_at: now, updated_at: now },
      { id: 'p-3', project_code: 'PRJ-2026-003', title: 'Multilingual Sign-Language Captioning for Lecture Streams', description: 'Real-time computer vision pipeline translating Indian Sign Language gestures into live lecture captions.', abstract: 'Uses MediaPipe pose landmarks and transformer sequence models for low-latency accessibility.', domain: 'AI & Computer Vision', sdg_goal: 'SDG 4: Quality Education', is_exclusive: true, max_teams: 1, status: 'available', academic_year_id: 'ay-2026', created_at: now, updated_at: now },
      { id: 'p-4', project_code: 'PRJ-2026-004', title: 'Adaptive Edge-AI Traffic Signal Controller Using Federated Vision', description: 'Decentralized traffic optimization at campus junctions using privacy-safe edge inference.', abstract: 'Trains lightweight YOLO models via federated averaging across intersection nodes.', domain: 'Smart Cities & Edge AI', sdg_goal: 'SDG 11: Sustainable Cities and Communities', is_exclusive: true, max_teams: 1, status: 'available', academic_year_id: 'ay-2026', created_at: now, updated_at: now },
    ],
    project_allocations: [
      { id: 'pa-1', team_id: 't-2', project_id: 'p-2', allocated_by: 'u-stu-3', allocation_type: 'student_claim', status: 'locked', allocated_at: now },
    ],
    supervisor_allocations: [
      { id: 'sa-1', team_id: 't-1', faculty_id: 'f-1', assigned_by: 'u-coord-1', assigned_at: now },
      { id: 'sa-2', team_id: 't-2', faculty_id: 'f-1', assigned_by: 'u-coord-1', assigned_at: now },
    ],
    reviewer_allocations: [
      { id: 'rva-1', team_id: 't-1', reviewer_id: 'u-rev-1', reviewer_type: 'external', assigned_by: 'u-coord-1', assigned_at: now },
      { id: 'rva-2', team_id: 't-2', reviewer_id: 'u-sup-1', reviewer_type: 'internal', assigned_by: 'u-coord-1', assigned_at: now },
      { id: 'rva-3', team_id: 't-2', reviewer_id: 'u-rev-1', reviewer_type: 'external', assigned_by: 'u-coord-1', assigned_at: now },
    ],
    review_schedules: [
      { id: 'rs-0', stage: 0, title: '0th Review — Problem Statement & SDG Alignment', description: 'Novelty (10), Abstract (8), SDG Alignment (7). Max 25.', scheduled_date: d(10), start_time: '09:30:00', end_time: '16:30:00', venue: 'Seminar Hall 1', eligible_departments: ['CSE'], status: 'scheduled' },
      { id: 'rs-1', stage: 1, title: '1st Review — Literature Survey & Methodology', description: '5 criteria × 10 marks. Max 50.', scheduled_date: d(35), start_time: '09:30:00', end_time: '16:30:00', venue: 'Seminar Hall 2', eligible_departments: ['CSE'], status: 'scheduled' },
      { id: 'rs-2', stage: 2, title: '2nd Review — Prototype & Implementation', description: '5 criteria × 10 marks. Max 50.', scheduled_date: d(65), start_time: '09:30:00', end_time: '16:30:00', venue: 'Innovation Lab 302', eligible_departments: ['CSE'], status: 'scheduled' },
      { id: 'rs-3', stage: 3, title: '3rd Review — Final Defense & Publication Verification', description: '5 criteria × 10 marks. Max 50.', scheduled_date: d(95), start_time: '09:30:00', end_time: '17:00:00', venue: 'Main Auditorium', eligible_departments: ['CSE'], status: 'scheduled' },
    ],
    review_criteria: [],
    review_submissions: [],
    review_marks: [],
    review_remarks: [],
    attendance: [],
    instructions: [
      { id: 'inst-1', title: 'Prepare 0th Review Problem Statement Deck', content: 'Please include clear novelty comparisons, SDG alignment, and system architecture block diagram before the 0th review.', is_important: true, target_team_ids: ['t-1', 't-2'], created_by: 'u-sup-1', created_at: now, updated_at: now },
    ],
    sdg_submissions: [],
    publications: [],
    templates: [
      { id: 'tpl-1', title: '0th Review Presentation Template', description: 'Official university slide deck format for 0th review.', category: 'review', file_name: '0th_Review_Template.pptx', file_path: 'official/0th_Review_Template.pptx', file_format: 'pptx', is_active: true, created_at: now },
    ],
    tasks: [
      { id: 'tsk-1', team_id: 't-1', title: 'Finalize Literature Survey Matrix', description: 'Compare 10 IEEE papers from 2023–2026.', assigned_to: 's-1', status: 'in_progress', due_date: d(7), created_by: 'u-stu-1', created_at: now, updated_at: now },
    ],
    meetings: [
      { id: 'mtg-1', team_id: 't-1', title: 'Weekly Supervisor Sync', agenda: 'Review project selection and 0th review slides.', meeting_date: new Date(Date.now() + 2 * 86400000).toISOString(), location_or_link: 'CSE Block Room 304', status: 'scheduled', created_by: 'u-sup-1', created_at: now },
    ],
    discussions: [
      { id: 'disc-1', team_id: 't-1', title: '0th Review Slide Division', created_by: 'u-stu-1', created_at: now },
    ],
    discussion_messages: [
      { id: 'dm-1', discussion_id: 'disc-1', team_id: 't-1', sender_id: 'u-stu-1', message: 'Let us finalize the novelty & SDG slides by Friday.', created_at: now },
    ],
    notifications: [
      { id: 'n-1', title: 'Project Selection Window Open', message: 'Teams can now browse and claim available capstone projects for AY 2026–2027.', category: 'allocation', target_role: 'student', created_at: now },
      { id: 'n-2', title: '0th Review Schedule Published', message: '0th Review is scheduled in 10 days at Seminar Hall 1.', category: 'review', target_role: null, created_at: now },
    ],
    notification_reads: [],
    support_requests: [],
    activity_logs: [
      { id: 'al-1', actor_id: 'u-coord-1', actor_role: 'coordinator', action: 'portal_initialized', entity_type: 'academic_settings', details: {}, created_at: now },
    ],
  };
}

function loadDb(): Record<string, Row[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  const init = createInitialDb();
  saveDb(init);
  return init;
}

function saveDb(db: Record<string, Row[]>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore
  }
}

function enrichRow(table: string, row: Row, db: Record<string, Row[]>): Row {
  const r = { ...row };
  const find = (t: string, id: any) => db[t]?.find((x) => x.id === id) || null;

  if (table === 'students') r.profile = find('profiles', r.user_id);
  if (table === 'faculty') r.profile = find('profiles', r.user_id);
  if (table === 'reviewer_accounts') r.profile = find('profiles', r.user_id);
  if (table === 'team_members') {
    const st = find('students', r.student_id);
    if (st) r.student = { ...st, profile: find('profiles', st.user_id) };
  }
  if (table === 'project_allocations') {
    r.project = find('projects', r.project_id);
    r.team = find('teams', r.team_id);
  }
  if (table === 'supervisor_allocations') {
    const fac = find('faculty', r.faculty_id);
    if (fac) r.faculty = { ...fac, profile: find('profiles', fac.user_id) };
    r.team = find('teams', r.team_id);
  }
  if (table === 'reviewer_allocations') {
    r.team = find('teams', r.team_id);
    r.reviewer_profile = find('profiles', r.reviewer_id);
  }
  if (['review_submissions', 'review_marks', 'sdg_submissions', 'publications'].includes(table)) {
    r.team = find('teams', r.team_id);
  }
  if (table === 'review_remarks' || table === 'instructions') {
    r.author = find('profiles', r.author_id || r.created_by);
  }
  if (table === 'attendance') {
    r.team = find('teams', r.team_id);
    const st = find('students', r.student_id);
    if (st) r.student = { ...st, profile: find('profiles', st.user_id) };
  }
  if (table === 'tasks') {
    const st = find('students', r.assigned_to);
    if (st) r.assignee = { ...st, profile: find('profiles', st.user_id) };
  }
  if (table === 'discussion_messages') r.sender = find('profiles', r.sender_id);
  if (table === 'activity_logs') r.actor = find('profiles', r.actor_id);
  return r;
}

class LocalQueryBuilder {
  private table: string;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: any = null;
  private onConflictCols: string[] = [];
  private filters: Array<(row: Row) => boolean> = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitVal: number | null = null;
  private headOnly = false;
  private countMode = false;
  private singleMode: 'none' | 'single' | 'maybe' = 'none';

  constructor(table: string) {
    this.table = table;
  }

  select(_cols = '*', opts?: { count?: 'exact'; head?: boolean }) {
    if (opts?.count) this.countMode = true;
    if (opts?.head) this.headOnly = true;
    return this;
  }

  insert(rows: Row | Row[]) {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch: Row) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.onConflictCols = (opts?.onConflict || 'id').split(',').map((s) => s.trim());
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: any) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  in(col: string, vals: any[]) {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }

  ilike(col: string, val: string) {
    const low = String(val).toLowerCase();
    this.filters.push((r) => String(r[col] || '').toLowerCase() === low);
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderCol = col;
    this.orderAsc = opts?.ascending !== false;
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybe';
    return this;
  }

  private execute(): Promise<{ data: any; error: { message: string } | null; count?: number }> {
    const db = loadDb();
    const tableRows = db[this.table] || [];
    const now = new Date().toISOString();

    if (this.op === 'insert') {
      const inserted = (this.payload as Row[]).map((item) => ({
        id: item.id || `${this.table}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: item.created_at || now,
        updated_at: item.updated_at || now,
        ...item,
      }));
      db[this.table] = [...tableRows, ...inserted];
      saveDb(db);
      const out = inserted.map((r) => enrichRow(this.table, r, db));
      return Promise.resolve({
        data: this.singleMode !== 'none' ? out[0] || null : out,
        error: null,
      });
    }

    if (this.op === 'upsert') {
      const upserted: Row[] = [];
      for (const item of this.payload as Row[]) {
        const idx = tableRows.findIndex((existing) =>
          this.onConflictCols.every((c) => existing[c] === item[c])
        );
        if (idx >= 0) {
          tableRows[idx] = { ...tableRows[idx], ...item, updated_at: now };
          upserted.push(tableRows[idx]);
        } else {
          const created = {
            id: item.id || `${this.table}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            created_at: now,
            updated_at: now,
            ...item,
          };
          tableRows.push(created);
          upserted.push(created);
        }
      }
      db[this.table] = tableRows;
      saveDb(db);
      return Promise.resolve({ data: upserted, error: null });
    }

    if (this.op === 'update') {
      const updated: Row[] = [];
      db[this.table] = tableRows.map((row) => {
        if (this.filters.every((f) => f(row))) {
          const next = { ...row, ...this.payload, updated_at: now };
          updated.push(next);
          return next;
        }
        return row;
      });
      saveDb(db);
      return Promise.resolve({ data: updated, error: null });
    }

    if (this.op === 'delete') {
      db[this.table] = tableRows.filter((row) => !this.filters.every((f) => f(row)));
      saveDb(db);
      return Promise.resolve({ data: [], error: null });
    }

    // SELECT
    let matched = tableRows.filter((r) => this.filters.every((f) => f(r)));
    if (this.orderCol) {
      const col = this.orderCol;
      matched = [...matched].sort((a, b) => {
        if (a[col] < b[col]) return this.orderAsc ? -1 : 1;
        if (a[col] > b[col]) return this.orderAsc ? 1 : -1;
        return 0;
      });
    }
    const totalCount = matched.length;
    if (this.limitVal !== null) matched = matched.slice(0, this.limitVal);

    if (this.headOnly) {
      return Promise.resolve({ data: null, error: null, count: totalCount });
    }

    const enriched = matched.map((r) => enrichRow(this.table, r, db));
    if (this.singleMode === 'single') {
      return Promise.resolve({
        data: enriched[0] || null,
        error: enriched[0] ? null : { message: 'Record not found' },
        count: this.countMode ? totalCount : undefined,
      });
    }
    if (this.singleMode === 'maybe') {
      return Promise.resolve({
        data: enriched[0] || null,
        error: null,
        count: this.countMode ? totalCount : undefined,
      });
    }

    return Promise.resolve({
      data: enriched,
      error: null,
      count: this.countMode ? totalCount : undefined,
    });
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: { message: string } | null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return this.execute().then(onfulfilled, onrejected);
  }
}

type AuthListener = (event: string, session: Session | null) => void;
const authListeners = new Set<AuthListener>();

function getStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setStoredSession(session: Session | null, event = 'SIGNED_IN') {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
  authListeners.forEach((cb) => cb(session ? event : 'SIGNED_OUT', session));
}

function buildSessionForUser(profile: Row): Session {
  const user: User = {
    id: profile.id,
    email: profile.email,
    app_metadata: {},
    user_metadata: { full_name: profile.full_name },
    aud: 'authenticated',
    created_at: profile.created_at,
  };
  return {
    access_token: `local-token-${profile.id}`,
    refresh_token: `local-refresh-${profile.id}`,
    expires_in: 3600,
    token_type: 'bearer',
    user,
  };
}

export const localSandboxClient = {
  from: (table: string) => new LocalQueryBuilder(table),

  rpc: async (fn: string, args: Row) => {
    if (fn === 'claim_project') {
      const db = loadDb();
      const session = getStoredSession();
      if (!session) return { data: null, error: { message: 'Not authenticated' } };
      const st = db.students.find((s) => s.user_id === session.user.id);
      const tm = st ? db.team_members.find((m) => m.student_id === st.id) : null;
      if (!tm) return { data: null, error: { message: 'You are not assigned to an active team.' } };

      const settings = db.academic_settings[0];
      if (!settings?.portal_open || !settings?.project_selection_open) {
        return { data: null, error: { message: 'Project selection is currently closed by the Coordinator.' } };
      }

      const existingTeam = db.project_allocations.find((a) => a.team_id === tm.team_id);
      if (existingTeam) return { data: null, error: { message: 'Your team has already claimed a project.' } };

      const proj = db.projects.find((p) => p.id === args.p_project_id);
      if (!proj || proj.status !== 'available') {
        return { data: null, error: { message: 'This project is no longer available.' } };
      }

      const alloc = {
        id: `pa-${Date.now()}`,
        team_id: tm.team_id,
        project_id: proj.id,
        allocated_by: session.user.id,
        allocation_type: 'student_claim',
        status: 'locked',
        allocated_at: new Date().toISOString(),
      };
      db.project_allocations.push(alloc);
      if (proj.is_exclusive) proj.status = 'claimed';
      db.activity_logs.unshift({
        id: `al-${Date.now()}`,
        actor_id: session.user.id,
        actor_role: 'student',
        action: 'project_claimed',
        entity_type: 'project_allocations',
        entity_id: alloc.id,
        details: { team_id: tm.team_id, project_code: proj.project_code },
        created_at: new Date().toISOString(),
      });
      saveDb(db);
      return { data: alloc, error: null };
    }
    return { data: null, error: { message: `Unknown RPC ${fn}` } };
  },

  functions: {
    invoke: async (name: string, { body }: { body: Row }) => {
      const db = loadDb();
      if (name === 'student-login') {
        const reg = String(body.registerNumber || '').trim().toUpperCase();
        const tCode = String(body.teamId || '').trim().toUpperCase();
        const student = db.students.find((s) => s.register_number.toUpperCase() === reg);
        const team = db.teams.find((t) => t.team_code.toUpperCase() === tCode);
        const member = student && team ? db.team_members.find((m) => m.student_id === student.id && m.team_id === team.id) : null;
        if (!member || !student) {
          return { data: { error: 'Invalid Team ID or Register Number. Try TEAM-2026-001 and 21CS001.' }, error: null };
        }
        const profile = db.profiles.find((p) => p.id === student.user_id);
        return { data: { email: profile?.email, token_hash: student.user_id }, error: null };
      }

      if (name === 'reviewer-login') {
        const code = String(body.reviewerCode || '').trim().toUpperCase();
        const rev = db.reviewer_accounts.find((r) => r.reviewer_code.toUpperCase() === code);
        if (!rev) return { data: { error: 'Invalid Reviewer ID. Try REV-EXT-01.' }, error: null };
        const profile = db.profiles.find((p) => p.id === rev.user_id);
        if (!profile) return { data: { error: 'Reviewer profile missing.' }, error: null };
        const session = buildSessionForUser(profile);
        setStoredSession(session);
        return { data: { session }, error: null };
      }

      if (name === 'bulk-import') {
        return { data: { imported: body.rows?.length || 0, failures: [] }, error: null };
      }

      return { data: null, error: { message: 'Unknown function' } };
    },
  },

  storage: {
    from: (bucket: string) => ({
      upload: async (path: string, file: File) => {
        const url = URL.createObjectURL(file);
        blobUrlMap.set(`${bucket}/${path}`, url);
        return { data: { path }, error: null };
      },
      createSignedUrl: async (path: string) => {
        const url = blobUrlMap.get(`${bucket}/${path}`) || 'data:text/plain;charset=utf-8,Preview%20ready%20in%20live%20Supabase%20Storage';
        return { data: { signedUrl: url }, error: null };
      },
      remove: async (paths: string[]) => {
        paths.forEach((p) => blobUrlMap.delete(`${bucket}/${p}`));
        return { data: [], error: null };
      },
    }),
  },

  auth: {
    getSession: async () => ({ data: { session: getStoredSession() }, error: null }),
    onAuthStateChange: (cb: AuthListener) => {
      authListeners.add(cb);
      return { data: { subscription: { unsubscribe: () => authListeners.delete(cb) } } };
    },
    verifyOtp: async ({ token_hash }: { token_hash: string }) => {
      const db = loadDb();
      const profile = db.profiles.find((p) => p.id === token_hash);
      if (!profile) return { data: { session: null }, error: { message: 'Invalid OTP token' } };
      const session = buildSessionForUser(profile);
      setStoredSession(session);
      return { data: { session }, error: null };
    },
    signInWithPassword: async ({ email }: { email: string; password: string }) => {
      const db = loadDb();
      const profile = db.profiles.find((p) => p.email.toLowerCase() === email.trim().toLowerCase());
      if (!profile) return { data: { session: null, user: null }, error: { message: 'Account not found in local sandbox.' } };
      const session = buildSessionForUser(profile);
      setStoredSession(session);
      return { data: { session, user: session.user }, error: null };
    },
    signOut: async () => {
      setStoredSession(null);
      return { error: null };
    },
    updateUser: async () => ({ data: {}, error: null }),
    resetPasswordForEmail: async () => ({ data: {}, error: null }),
  },
} as unknown as SupabaseClient;
