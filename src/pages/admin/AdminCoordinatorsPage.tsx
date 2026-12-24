import React, { useEffect, useState, useCallback } from 'react';
import { UserPlus, ShieldCheck, Check, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Profile, CoordinatorAllocation } from '@/types/database';

interface CoordRow {
  profile: Profile;
  isActive: boolean;
  assignedCount: number;
}

export function AdminCoordinatorsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [coordinators, setCoordinators] = useState<CoordRow[]>([]);
  const [facultyCandidates, setFacultyCandidates] = useState<Profile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [roleRes, allocRes, facRes] = await Promise.all([
      supabase.from('user_roles').select('user_id, is_active, profile:profiles(*)').eq('role', 'coordinator'),
      supabase.from('coordinator_allocations').select('coordinator_id, team_id').eq('status', 'active'),
      supabase.from('faculty').select('user_id, profile:profiles(*)'),
    ]);
    const counts: Record<string, number> = {};
    ((allocRes.data || []) as Array<Pick<CoordinatorAllocation, 'coordinator_id' | 'team_id'>>).forEach((a) => {
      counts[a.coordinator_id] = (counts[a.coordinator_id] || 0) + 1;
    });
    const coordRows = ((roleRes.data || []) as unknown as Array<{ user_id: string; is_active: boolean; profile: Profile | null }>)
      .filter((r) => Boolean(r.profile))
      .map((r) => ({
        profile: r.profile!,
        isActive: r.is_active,
        assignedCount: counts[r.user_id] || 0,
      }));
    setCoordinators(coordRows);

    const coordIds = new Set(coordRows.map((c) => c.profile.id));
    const facProfs = ((facRes.data || []) as unknown as Array<{ profile: Profile | null }>)
      .map((f) => f.profile)
      .filter((p): p is Profile => Boolean(p && !coordIds.has(p.id)));
    setFacultyCandidates(facProfs);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleCoordinatorRole = async (userId: string, nextActive: boolean, name: string) => {
    setBusyId(userId);
    const { error } = await supabase
      .from('user_roles')
      .upsert({ user_id: userId, role: 'coordinator', is_active: nextActive }, { onConflict: 'user_id,role' });
    if (!error && nextActive) {
      await supabase.from('coordinators').upsert({ user_id: userId, department: 'Academic' }, { onConflict: 'user_id' });
    }
    setBusyId(null);
    if (error) {
      toast.error('Update Failed', error.message);
    } else {
      toast.success(nextActive ? 'Coordinator Enabled' : 'Coordinator Disabled', `${name} updated.`);
      void logActivity({
        actorId: user?.id,
        actorRole: 'admin',
        action: nextActive ? 'coordinator_role_granted' : 'coordinator_role_revoked',
        entityType: 'user_roles',
        entityId: userId,
        details: { name },
      });
      void load(true);
    }
  };

  if (loading) return <LoadingState message="Loading coordinators..." />;

  const q = search.trim().toLowerCase();
  const filteredFac = q
    ? facultyCandidates.filter((f) => f.full_name.toLowerCase().includes(q) || f.email.toLowerCase().includes(q))
    : facultyCandidates.slice(0, 12);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Coordinator Accounts &amp; Management</h1>
        <p className="text-body-md text-[#6B6370]">
          Create or manage Coordinator accounts and monitor how many teams each Coordinator oversees.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {coordinators.map((c) => (
          <div key={c.profile.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Coordinator
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-label-sm font-bold ${c.isActive ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'}`}>
                  {c.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h2 className="font-headline text-title-md text-[#3B0764] mt-2">{c.profile.full_name}</h2>
              <p className="text-body-sm text-[#6B6370] truncate">{c.profile.email}</p>
              <p className="text-label-md text-[#5B1682] font-semibold mt-2">
                Assigned Teams: {c.assignedCount}
              </p>
            </div>
            <button
              type="button"
              disabled={busyId === c.profile.id}
              onClick={() => toggleCoordinatorRole(c.profile.id, !c.isActive, c.profile.full_name)}
              className={`w-full py-2 px-3 rounded-full text-label-sm font-bold border ${
                c.isActive
                  ? 'border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]'
                  : 'bg-[#681B91] text-white border-[#681B91] hover:bg-[#521373]'
              }`}
            >
              {c.isActive ? 'Deactivate Coordinator' : 'Activate Coordinator'}
            </button>
          </div>
        ))}
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md text-[#3B0764]">Grant Coordinator Role to Faculty</h2>
            <p className="text-body-sm text-[#6B6370]">Assign the Coordinator role to any faculty member so they can manage assigned teams.</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search faculty..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-light-outline-variant text-body-md"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredFac.map((f) => (
            <div key={f.id} className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] font-bold truncate">{f.full_name}</p>
                <p className="text-body-sm text-[#6B6370] truncate">{f.email}</p>
              </div>
              <button
                type="button"
                disabled={busyId === f.id}
                onClick={() => toggleCoordinatorRole(f.id, true, f.full_name)}
                className="px-3 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" /> Grant
              </button>
            </div>
          ))}
          {filteredFac.length === 0 && (
            <p className="text-body-md text-[#6B6370] col-span-full inline-flex items-center gap-1.5">
              <Check className="w-4 h-4 text-[#15803D]" /> No matching faculty candidates found.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
