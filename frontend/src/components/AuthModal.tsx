import { useState } from 'react';
import type { FormEvent } from 'react';
import { Lock, Mail, Building, User, X, AlertCircle, CheckCircle2, ShieldCheck, Globe } from 'lucide-react';
import { signInUser, signUpUser, UserSession } from '../services/authService';
import { navigateTo } from '../utils/router';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: UserSession, orgName?: string) => Promise<void> | void;
  variant?: 'modal' | 'gate';
  onEnterDemoMode?: () => void;
}

export function AuthModal({
  isOpen,
  onClose,
  onAuthSuccess,
  variant = 'modal',
  onEnterDemoMode,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  if (variant === 'modal' && !isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessNotice(null);
    setLoading(true);

    if (mode === 'signin') {
      const { user, error } = await signInUser(email.trim(), password);
      if (error) {
        setLoading(false);
        if (error.toLowerCase().includes('invalid login credentials')) {
          setErrorMessage(
            'Invalid email or password. If you have not created an account yet, switch to the "Create Account & Org" tab first to register.'
          );
        } else if (error.toLowerCase().includes('email not confirmed')) {
          setErrorMessage(
            'Your email address has not been confirmed yet. Check your inbox for the Supabase confirmation link, or disable "Confirm email" in Supabase Authentication settings.'
          );
        } else {
          setErrorMessage(error);
        }
        return;
      }
      if (user) {
        try {
          await onAuthSuccess(user);
          setLoading(false);
          onClose();
        } catch (err) {
          setLoading(false);
          setErrorMessage((err as Error).message || 'Failed to load organisation workspace.');
        }
      } else {
        setLoading(false);
      }
    } else {
      if (!fullName.trim()) {
        setLoading(false);
        setErrorMessage('Please enter your full name.');
        return;
      }
      const { user, error, requiresConfirmation } = await signUpUser(
        email.trim(),
        password,
        fullName.trim(),
        orgName.trim()
      );
      if (error) {
        setLoading(false);
        setErrorMessage(error);
        return;
      }
      if (requiresConfirmation) {
        setLoading(false);
        setSuccessNotice(
          'Registration successful! Please check your email inbox to confirm your account (or disable email confirmation in your Supabase dashboard for instant login).'
        );
      } else if (user) {
        try {
          await onAuthSuccess(user, orgName.trim());
          setLoading(false);
          onClose();
        } catch (err) {
          setLoading(false);
          setErrorMessage((err as Error).message || 'Account created, but failed to initialize organisation.');
        }
      } else {
        setLoading(false);
      }
    }
  };

  const authCard = (
    <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_24px_64px_rgba(15,23,42,0.14)]">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <h2 id="auth-modal-title" className="font-display text-lg font-bold text-slate-950">
            {mode === 'signin' ? 'Sign in to DisasterFund' : 'Create Relief Account'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Secure Supabase PostgreSQL Authentication &amp; Multi-Tenant RLS
          </p>
        </div>
        {variant === 'modal' && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        )}
      </div>

      {/* Tab switch */}
      <div className="mt-4 flex rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setErrorMessage(null);
          }}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
            mode === 'signin'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setErrorMessage(null);
          }}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
            mode === 'signup'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          Create Account &amp; Org
        </button>
      </div>

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
          <p>{errorMessage}</p>
        </div>
      )}

      {successNotice && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
          <p>{successNotice}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {mode === 'signup' && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name</label>
              <div className="relative mt-1">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Priyantha Silva"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Organisation Name</label>
              <div className="relative mt-1">
                <Building className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Hope Relief Foundation"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700">Email Address</label>
          <div className="relative mt-1">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="coordinator@hoperelief.org"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700">Password</label>
          <div className="relative mt-1">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-[#0B3B2E] py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#082C22] disabled:opacity-50 transition-colors"
        >
          {loading ? 'Connecting...' : mode === 'signin' ? 'Sign In' : 'Create Account & Organisation'}
        </button>
      </form>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>Exploring UI without an account?</span>
        <button
          type="button"
          onClick={() => {
            if (variant === 'gate' && onEnterDemoMode) {
              onEnterDemoMode();
            } else {
              onClose();
            }
          }}
          className="font-semibold text-emerald-800 hover:text-emerald-950 underline"
        >
          {variant === 'gate' ? 'Open Fictional Demo Sandbox' : 'Continue in Demo Mode'}
        </button>
      </div>
    </div>
  );

  if (variant === 'gate') {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex flex-col items-center justify-center px-4 py-10">
        <div className="mb-6 text-center max-w-md">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B3B2E] text-emerald-100 shadow-sm">
            <ShieldCheck className="h-6 w-6" aria-hidden={true} />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950">
            DisasterFund
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Transparent Relief. Protected People. · Organisation Portal
          </p>
          <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">
            Private NGO financial records and relief campaigns are protected by Supabase Authentication and Row Level Security. Sign in or create an organisation account to continue.
          </p>
        </div>
        {authCard}
        <button
          type="button"
          onClick={() => navigateTo('/portal')}
          className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-slate-50 transition-colors"
        >
          <Globe className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
          <span>View Public Transparency Portal</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      {authCard}
    </div>
  );
}
