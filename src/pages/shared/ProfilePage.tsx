import React, { useState, useEffect } from 'react';
import {
  Save,
  Smartphone,
  Download,
  Pencil,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Modal } from '@/components/ui/Modal';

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

function getInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfilePage() {
  const { profile, activeRole, roles, student, faculty, reviewer, coordinator, refreshProfile } = useAuth();
  const toast = useToast();

  // Edit Profile Modal state
  const [editOpen, setEditOpen] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phoneDigits, setPhoneDigits] = useState(extractTenDigits(profile?.phone));
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);

  // Change Password Modal state
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConf, setShowConf] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [updatingPwd, setUpdatingPwd] = useState(false);

  // PWA Install state
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setFullName(profile?.full_name || '');
    setPhoneDigits(extractTenDigits(profile?.phone));
    setBio(profile?.bio || '');
  }, [profile]);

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
      toast.success('App Installed', 'Project Portal has been added to your device.');
      setInstallPrompt(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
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
      setEditOpen(false);
      toast.success('Profile Updated', 'Your permitted profile details have been saved.');
    }
  };

  const openPwdModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError(null);
    setShowCur(false);
    setShowNew(false);
    setShowConf(false);
    setPwdOpen(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (!profile?.email) {
      setPwdError('Account email not found.');
      return;
    }
    if (!currentPassword) {
      setPwdError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 6) {
      setPwdError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New password and confirm password do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwdError('New password must be different from your current password.');
      return;
    }

    setUpdatingPwd(true);
    // Verify current password using signInWithPassword
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: profile.email,
      password: currentPassword,
    });
    if (verifyErr) {
      setUpdatingPwd(false);
      setPwdError('Current password is incorrect.');
      return;
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    setUpdatingPwd(false);
    if (updateErr) {
      setPwdError(updateErr.message);
      return;
    }

    setPwdOpen(false);
    toast.success('Password Changed', 'Your account password has been updated securely.');
  };

  const roleLabel =
    activeRole === 'student'
      ? 'Student'
      : activeRole === 'supervisor'
      ? 'Supervisor'
      : activeRole === 'reviewer'
      ? 'Reviewer'
      : 'Coordinator';

  const infoTiles: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'FULL NAME', value: profile?.full_name || '—' },
    { label: 'INSTITUTIONAL EMAIL', value: profile?.email || '—' },
    { label: 'PHONE NUMBER', value: profile?.phone || 'Not provided', mono: Boolean(profile?.phone) },
    { label: 'DEPARTMENT', value: profile?.department || '—' },
  ];

  if (student) {
    infoTiles.push(
      { label: 'REGISTER NUMBER', value: student.register_number, mono: true },
      { label: 'BATCH', value: student.batch || '2026-27' },
      { label: 'YEAR OF STUDY', value: `Year ${student.year}` },
      { label: 'SEMESTER', value: `Semester ${student.semester}` },
      { label: 'SECTION', value: student.section || 'A' },
      { label: 'CGPA / STATUS', value: student.cgpa ? `${student.cgpa}` : 'Active' }
    );
  } else if (faculty) {
    infoTiles.push(
      { label: 'EMPLOYEE ID', value: faculty.employee_id, mono: true },
      { label: 'DESIGNATION', value: faculty.designation || 'Faculty' },
      { label: 'ASSIGNED ROLES', value: roles.map((r) => r.toUpperCase()).join(', ') || roleLabel }
    );
  } else if (reviewer) {
    infoTiles.push(
      { label: 'REVIEWER CODE', value: reviewer.reviewer_code, mono: true },
      { label: 'REVIEWER TYPE', value: reviewer.reviewer_type.toUpperCase() },
      { label: 'ASSIGNED SECTIONS', value: reviewer.assigned_sections?.length ? reviewer.assigned_sections.join(', ') : 'All Assigned' }
    );
  } else if (coordinator) {
    infoTiles.push(
      { label: 'PORTAL ROLE', value: 'Academic Coordinator' },
      { label: 'OFFICE LOCATION', value: coordinator.office_location || 'Academic Block' }
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">My Profile &amp; App Settings</h1>
        <p className="text-body-md text-[#6B6370]">
          Manage your institutional profile, account password, and mobile app installation.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Profile Card (Reference-inspired layout) */}
        <div className="xl:col-span-8 bg-white border border-[#E5E0EB] rounded-2xl p-5 sm:p-6 shadow-card flex flex-col gap-5">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EFEAF4]">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-16 h-16 rounded-full bg-[#681B91] text-white flex items-center justify-center font-headline text-title-lg font-bold ring-4 ring-[#F3E8FF] shrink-0">
                {getInitials(profile?.full_name)}
              </div>
              <div className="min-w-0">
                <h2 className="font-headline text-title-md text-[#3B0764] font-bold truncate">
                  {profile?.full_name || 'User'}
                </h2>
                <p className="text-body-sm text-[#6B6370] truncate">{profile?.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="px-3.5 py-1 rounded-full bg-[#F3E8FF] text-[#681B91] text-label-sm font-bold">
                {roleLabel}
              </span>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="px-4 py-1.5 rounded-full border border-[#681B91] text-[#681B91] text-label-md font-semibold hover:bg-[#681B91] hover:text-white transition-colors inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Profile
              </button>
            </div>
          </div>

          {/* 2-Column Info Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {infoTiles.map((tile) => (
              <div key={tile.label} className="bg-[#F7F5F9] rounded-xl px-4 py-3 flex flex-col gap-0.5">
                <span className="text-[11px] tracking-wider uppercase font-semibold text-[#6B6370]">
                  {tile.label}
                </span>
                <span
                  className={`text-body-md font-semibold truncate ${
                    tile.mono ? 'font-mono text-[#681B91]' : 'text-[#1F1A21]'
                  }`}
                >
                  {tile.value}
                </span>
              </div>
            ))}
            <div className="sm:col-span-2 bg-[#F7F5F9] rounded-xl px-4 py-3 flex flex-col gap-0.5">
              <span className="text-[11px] tracking-wider uppercase font-semibold text-[#6B6370]">
                ACADEMIC BIO / RESEARCH INTERESTS
              </span>
              <span className="text-body-md text-[#1F1A21]">
                {profile?.bio || 'No academic bio added yet. Click Edit Profile to update.'}
              </span>
            </div>
          </div>

          {/* Bottom Account Active & Change Password Bar */}
          <div className="bg-[#F7F5F9] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[#15803D] text-label-lg font-semibold">
              <ShieldCheck className="w-5 h-5" />
              <span>Account Active</span>
            </div>
            <button
              type="button"
              onClick={openPwdModal}
              className="px-4 py-2 rounded-full border border-[#681B91] bg-white text-[#681B91] text-label-md font-bold hover:bg-[#681B91] hover:text-white transition-colors inline-flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              Change Password
            </button>
          </div>
        </div>

        {/* Right Column: PWA Install & Security Summary */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/app-icon.png"
                alt="Project Portal Icon"
                className="w-12 h-12 rounded-xl object-contain shrink-0"
              />
              <div>
                <h3 className="font-headline text-title-md text-[#681B91] font-bold">
                  Install Project Portal App (PWA)
                </h3>
                <p className="text-body-sm text-[#6B6370]">
                  Rajalakshmi Engineering College &bull; Fast home-screen access
                </p>
              </div>
            </div>

            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="w-full px-4 py-2.5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                Install App Now
              </button>
            )}

            <div className="bg-[#F6F4F7] rounded-xl p-4 flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-[#681B91] shrink-0 mt-0.5" />
              <div>
                <p className="text-label-md text-[#1F1A21] font-bold">Browser Installation Guide</p>
                <p className="text-body-sm text-[#6B6370] mt-1">
                  In Chrome, Edge, or Brave, click the <strong className="text-[#1F1A21]">Install icon</strong> in the address bar or open browser menu &rarr;{' '}
                  <strong className="text-[#1F1A21]">Install Project Portal / Add to Home screen</strong>. On iPhone Safari, tap{' '}
                  <strong className="text-[#1F1A21]">Share &rarr; Add to Home Screen</strong>.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
            <h3 className="font-headline text-title-sm text-[#3B0764] font-bold">Account Security</h3>
            <div className="flex items-start gap-2.5 text-body-sm text-[#6B6370]">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <span>Keep your institutional password private and update it periodically using Change Password.</span>
            </div>
            <div className="flex items-start gap-2.5 text-body-sm text-[#6B6370]">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <span>Your mobile number (+91) is used for project &amp; review coordination.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Popup */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile Details"
        subtitle="Update your display name, 10-digit mobile number, and academic bio."
        size="md"
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant text-body-md"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">Phone Number (10 digits)</label>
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
          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">Academic Bio / Research Interests</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write a short summary of your domain interests..."
              className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant text-body-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EFEAF4]">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E5E0EB] text-[#6B6370] text-label-md font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Password Popup */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="Change Password"
        subtitle="Verify your current password before setting a new password."
        size="sm"
      >
        <form onSubmit={handleChangePassword} className="flex flex-col gap-4">
          {pwdError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-body-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pwdError}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">Current Password</label>
            <div className="relative">
              <input
                type={showCur ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-light-outline-variant text-body-md"
              />
              <button
                type="button"
                onClick={() => setShowCur((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6370] hover:text-[#3B0764]"
              >
                {showCur ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">New Password</label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-light-outline-variant text-body-md"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6370] hover:text-[#3B0764]"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-label-md font-bold text-[#3B0764]">Confirm New Password</label>
            <div className="relative">
              <input
                type={showConf ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-light-outline-variant text-body-md"
              />
              <button
                type="button"
                onClick={() => setShowConf((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6370] hover:text-[#3B0764]"
              >
                {showConf ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#EFEAF4]">
            <button
              type="button"
              onClick={() => setPwdOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E5E0EB] text-[#6B6370] text-label-md font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingPwd}
              className="px-5 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-60"
            >
              {updatingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
