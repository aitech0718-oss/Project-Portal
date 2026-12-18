import React, { useState, useEffect } from 'react';
import { Save, UserCheck, Smartphone, Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function extractTenDigits(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function ProfilePage() {
  const { profile, activeRole, student, faculty, reviewer, coordinator, refreshProfile } = useAuth();
  const toast = useToast();

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phoneDigits, setPhoneDigits] = useState(extractTenDigits(profile?.phone));
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      toast.success('App Installed', 'Project Allotment Portal has been added to your device.');
      setInstallPrompt(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    if (phoneDigits.length > 0 && phoneDigits.length !== 10) {
      toast.error('Invalid Phone Number', 'Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setSaving(true);
    const formattedPhone = phoneDigits.length === 10 ? `+91 ${phoneDigits}` : null;
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), phone: formattedPhone, bio: bio.trim() || null })
      .eq('id', profile.id);
    setSaving(false);
    if (error) {
      toast.error('Failed to update profile', error.message);
    } else {
      await refreshProfile();
      toast.success('Profile Updated', 'Your permitted profile details have been saved.');
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">My Profile &amp; App Settings</h1>
        <p className="text-body-md text-[#6B6370]">
          View your institutional details, update contact info, and install the mobile app.
        </p>
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 sm:p-6 shadow-card flex flex-col gap-5">
        <div className="flex items-center gap-4 pb-4 border-b border-light-outline-variant">
          <div className="w-14 h-14 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-headline-md shrink-0">
            {(profile?.full_name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="font-headline text-title-md text-[#3B0764] truncate">{profile?.full_name}</h2>
            <p className="text-body-md text-[#6B6370] truncate">{profile?.email}</p>
            <span className="inline-flex items-center gap-1 mt-1 px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold uppercase">
              <UserCheck className="w-3.5 h-3.5" />
              {activeRole}
            </span>
          </div>
        </div>

        {/* Academic / Institutional Read-only Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F9F6FB] p-4 rounded-xl border border-light-outline-variant/60">
          <div>
            <p className="text-label-sm text-[#6B6370]">Department</p>
            <p className="text-body-md font-bold text-[#3B0764] mt-0.5">{profile?.department || '—'}</p>
          </div>
          {student && (
            <>
              <div>
                <p className="text-label-sm text-[#6B6370]">Register Number</p>
                <p className="font-mono text-mono-sm text-[#5B1682] font-bold mt-0.5">{student.register_number}</p>
              </div>
              <div>
                <p className="text-label-sm text-[#6B6370]">Year / Semester / Section</p>
                <p className="text-body-md font-bold text-[#3B0764] mt-0.5">
                  Year {student.year} &bull; Sem {student.semester} &bull; Sec {student.section || 'A'}
                </p>
              </div>
              <div>
                <p className="text-label-sm text-[#6B6370]">Batch</p>
                <p className="text-body-md font-bold text-[#3B0764] mt-0.5">{student.batch || '—'}</p>
              </div>
            </>
          )}
          {faculty && (
            <>
              <div>
                <p className="text-label-sm text-[#6B6370]">Employee ID</p>
                <p className="font-mono text-mono-sm text-[#5B1682] font-bold mt-0.5">{faculty.employee_id}</p>
              </div>
              <div>
                <p className="text-label-sm text-[#6B6370]">Designation</p>
                <p className="text-body-md font-bold text-[#3B0764] mt-0.5">{faculty.designation}</p>
              </div>
            </>
          )}
          {reviewer && (
            <>
              <div>
                <p className="text-label-sm text-[#6B6370]">Reviewer Code</p>
                <p className="font-mono text-mono-sm text-[#5B1682] font-bold mt-0.5">{reviewer.reviewer_code}</p>
              </div>
              <div>
                <p className="text-label-sm text-[#6B6370]">Reviewer Type</p>
                <p className="text-body-md font-bold text-[#3B0764] mt-0.5 uppercase">{reviewer.reviewer_type}</p>
              </div>
            </>
          )}
          {coordinator && (
            <div>
              <p className="text-label-sm text-[#6B6370]">Office Location</p>
              <p className="text-body-md font-bold text-[#3B0764] mt-0.5">{coordinator.office_location || 'Academic Block'}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-[#3B0764]">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant text-body-md"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-[#3B0764]">Phone Number (10 digits)</label>
              <div className="flex items-center rounded-lg border border-light-outline-variant overflow-hidden bg-light-surface focus-within:ring-2 focus-within:ring-light-primary/30 focus-within:border-light-primary">
                <span className="px-3 py-2.5 bg-[#F9F6FB] border-r border-light-outline-variant font-mono text-mono-sm font-bold text-[#5B1682] select-none">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phoneDigits}
                  onChange={(e) => setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className="flex-1 px-3 py-2.5 font-mono text-mono-sm text-[#3B0764] focus:outline-none"
                />
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-[#3B0764]">Academic Bio / Research Interests</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant text-body-md"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Install App (PWA) & Browser Installation Guide */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/app-icon.png"
              alt="REC Project Portal Icon"
              className="w-12 h-12 rounded-xl object-contain shrink-0"
            />
            <div>
              <h3 className="font-headline text-title-md text-[#681B91] font-bold">
                Install Project Portal App (PWA)
              </h3>
              <p className="text-body-md text-[#6B6370]">
                Rajalakshmi Engineering College &bull; Fast home-screen access &amp; offline portal viewing
              </p>
            </div>
          </div>
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallApp}
              className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-md hover:bg-[#521373] inline-flex items-center gap-2 shrink-0 self-start sm:self-center"
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
          )}
        </div>

        <div className="bg-[#F6F4F7] rounded-xl p-4 flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-[#681B91] shrink-0 mt-0.5" />
          <div>
            <p className="text-label-lg text-[#1F1A21] font-bold">Browser Installation Guide</p>
            <p className="text-body-md text-[#6B6370] mt-1">
              In Chrome, Edge, or Brave, click the <strong className="text-[#1F1A21]">Install icon</strong> in the address bar or open browser menu &rarr;{' '}
              <strong className="text-[#1F1A21]">Install Project Portal / Add to Home screen</strong>. On iPhone Safari, tap{' '}
              <strong className="text-[#1F1A21]">Share &rarr; Add to Home Screen</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
