import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import type {
  PortalRole,
  Profile,
  StudentRecord,
  FacultyRecord,
  ReviewerAccount,
  CoordinatorRecord,
} from '@/types/database';

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: PortalRole[];
  activeRole: PortalRole | null;
  student: StudentRecord | null;
  faculty: FacultyRecord | null;
  reviewer: ReviewerAccount | null;
  coordinator: CoordinatorRecord | null;
  teamId: string | null;
  loading: boolean;
  sessionExpired: boolean;
}

interface AuthContextValue extends AuthState {
  signInUniversal: (identifier: string, password: string) => Promise<{ error?: string; redirectRole?: PortalRole; rolesCount?: number }>;
  signInStudent: (teamId: string, registerNumber: string) => Promise<{ error?: string }>;
  signInWithEmail: (email: string, password: string, expectedRole: PortalRole) => Promise<{ error?: string }>;
  signInReviewer: (credential: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  switchRole: (role: PortalRole) => void;
  refreshProfile: () => Promise<void>;
  clearSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getRoleHomePath(role: PortalRole | null): string {
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'student':
      return '/student/dashboard';
    case 'supervisor':
      return '/supervisor/dashboard';
    case 'reviewer':
      return '/reviewer/dashboard';
    case 'coordinator':
      return '/coordinator/dashboard';
    default:
      return '/login';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    profile: null,
    roles: [],
    activeRole: null,
    student: null,
    faculty: null,
    reviewer: null,
    coordinator: null,
    teamId: null,
    loading: true,
    sessionExpired: false,
  });

  const loadUserContext = useCallback(async (session: Session | null, preferredRole?: PortalRole) => {
    if (!session?.user) {
      setState({
        session: null,
        user: null,
        profile: null,
        roles: [],
        activeRole: null,
        student: null,
        faculty: null,
        reviewer: null,
        coordinator: null,
        teamId: null,
        loading: false,
        sessionExpired: false,
      });
      return;
    }

    const userId = session.user.id;
    const [profileRes, rolesRes, studentRes, facultyRes, reviewerRes, coordRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', userId).eq('is_active', true),
      supabase.from('students').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('faculty').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('reviewer_accounts').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('coordinators').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    const roles = ((rolesRes.data || []) as Array<{ role: PortalRole }>).map((r) => r.role);
    let teamId: string | null = null;
    if (studentRes.data?.id) {
      const { data: tm } = await supabase
        .from('team_members')
        .select('team_id')
        .eq('student_id', studentRes.data.id)
        .maybeSingle();
      teamId = tm?.team_id || null;
    }

    const storedRole = sessionStorage.getItem('pap_active_role') as PortalRole | null;
    const priorityOrder: PortalRole[] = ['admin', 'coordinator', 'supervisor', 'reviewer', 'student'];
    let activeRole: PortalRole | null = null;
    if (preferredRole && roles.includes(preferredRole)) {
      activeRole = preferredRole;
    } else if (storedRole && roles.includes(storedRole)) {
      activeRole = storedRole;
    } else if (roles.length > 0) {
      activeRole = priorityOrder.find((r) => roles.includes(r)) || roles[0];
    }

    if (activeRole) {
      sessionStorage.setItem('pap_active_role', activeRole);
    }

    setState({
      session,
      user: session.user,
      profile: (profileRes.data as Profile) || null,
      roles,
      activeRole,
      student: (studentRes.data as StudentRecord) || null,
      faculty: (facultyRes.data as FacultyRecord) || null,
      reviewer: (reviewerRes.data as ReviewerAccount) || null,
      coordinator: (coordRes.data as CoordinatorRecord) || null,
      teamId,
      loading: false,
      sessionExpired: false,
    });
  }, []);

  useEffect(() => {
    let hadSession = false;
    supabase.auth.getSession().then(({ data: { session } }: { data: { session: Session | null } }) => {
      hadSession = Boolean(session);
      loadUserContext(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: string, session: Session | null) => {
      if (event === 'SIGNED_OUT' && hadSession) {
        hadSession = false;
        sessionStorage.removeItem('pap_active_role');
        loadUserContext(null);
      } else if (event === 'TOKEN_REFRESHED' && !session && hadSession) {
        setState((prev) => ({ ...prev, sessionExpired: true, session: null, user: null }));
      } else if (session) {
        hadSession = true;
        loadUserContext(session);
      }
    });

    return () => subscription.unsubscribe();
  }, [loadUserContext]);

  const signInUniversal = async (identifier: string, password: string) => {
    const raw = identifier.trim();
    const email = raw.includes('@') ? raw.toLowerCase() : `${raw.toLowerCase()}@rajalakshmi.edu.in`;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) {
      return { error: error?.message || 'Invalid email / roll number or password.' };
    }

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', data.user.id)
      .eq('is_active', true);

    const authorizedRoles = ((roleRows || []) as Array<{ role: PortalRole }>).map((r) => r.role);
    if (authorizedRoles.length === 0) {
      await supabase.auth.signOut();
      return { error: 'No active portal role is assigned to this account. Contact the Coordinator.' };
    }

    const priorityOrder: PortalRole[] = ['admin', 'coordinator', 'supervisor', 'reviewer', 'student'];
    const primaryRole = priorityOrder.find((r) => authorizedRoles.includes(r)) || authorizedRoles[0];
    await loadUserContext(data.session, primaryRole);
    void logActivity({
      actorId: data.user.id,
      actorRole: primaryRole,
      action: 'user_login',
      entityType: 'auth',
      details: { identifier: raw, roles: authorizedRoles },
    });
    return { redirectRole: primaryRole, rolesCount: authorizedRoles.length };
  };

  const signInStudent = async (teamId: string, registerNumber: string) => {
    const { data, error } = await supabase.functions.invoke('student-login', {
      body: { teamId, registerNumber },
    });
    if (error || data?.error) {
      return { error: data?.error || error?.message || 'Student authentication failed.' };
    }
    const { data: otpData, error: otpErr } = await supabase.auth.verifyOtp({
      token_hash: data.token_hash,
      type: 'magiclink',
    });
    if (otpErr || !otpData.session) {
      return { error: otpErr?.message || 'Could not establish student session.' };
    }
    await loadUserContext(otpData.session, 'student');
    return {};
  };

  const signInWithEmail = async (email: string, password: string, expectedRole: PortalRole) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.session) {
      return { error: error?.message || 'Invalid email or password.' };
    }

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', data.user.id)
      .eq('is_active', true);

    const authorizedRoles = ((roleRows || []) as Array<{ role: PortalRole }>).map((r) => r.role);
    if (!authorizedRoles.includes(expectedRole)) {
      await supabase.auth.signOut();
      return {
        error: `Your account is not authorized for the ${expectedRole} portal. Please select your assigned role tab.`,
      };
    }

    await loadUserContext(data.session, expectedRole);
    return {};
  };

  const signInReviewer = async (credential: string, password: string) => {
    const normalized = credential.trim();
    const isEmail = normalized.includes('@');
    if (isEmail) {
      return signInWithEmail(normalized, password, 'reviewer');
    }
    // Reviewer code login via Edge Function or mapped institutional email
    const { data, error } = await supabase.functions.invoke('reviewer-login', {
      body: { reviewerCode: normalized, password },
    });
    if (error || data?.error) {
      return { error: data?.error || 'Invalid reviewer credentials. Use your reviewer email or configured reviewer ID.' };
    }
    if (data?.session) {
      await supabase.auth.setSession(data.session);
      await loadUserContext(data.session, 'reviewer');
    }
    return {};
  };

  const signOut = async () => {
    sessionStorage.removeItem('pap_active_role');
    await supabase.auth.signOut();
    await loadUserContext(null);
  };

  const switchRole = (role: PortalRole) => {
    if (state.roles.includes(role)) {
      sessionStorage.setItem('pap_active_role', role);
      setState((prev) => ({ ...prev, activeRole: role }));
    }
  };

  const refreshProfile = async () => {
    if (state.session) {
      await loadUserContext(state.session, state.activeRole || undefined);
    }
  };

  const clearSessionExpired = () => {
    setState((prev) => ({ ...prev, sessionExpired: false }));
  };

  return (
    <AuthContext.Provider
      value={{
        ...state,
        signInUniversal,
        signInStudent,
        signInWithEmail,
        signInReviewer,
        signOut,
        switchRole,
        refreshProfile,
        clearSessionExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
