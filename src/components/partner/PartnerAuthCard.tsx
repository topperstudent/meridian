import { useState, type FormEvent } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { auth, googleProvider } from '../../firebase';
import { ensureFirebaseUserSession, FIREBASE_TOKEN_PREFIX } from '../../services/firestoreService';
import { safeFetchJson } from '../../utils/apiClient';
import { localLoginPartner, localRegisterPartner } from '../../utils/localFallback';
import type { PartnerSession } from '../PartnerStudio';

interface PartnerAuthCardProps {
  needsFirstRunClaim: boolean | null;
  onClaimedFirstRunAdmin: () => void;
  onAuthenticated: (token: string, session: PartnerSession) => void;
}

const INPUT_CLASS =
  'mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-950 focus:border-slate-950 focus:outline-none';

function getAuthEndpoint(authTab: 'register' | 'login' | 'admin', needsClaim: boolean | null): string {
  if (authTab === 'register') return '/api/partner/register';
  if (authTab === 'login') return '/api/partner/login';
  return needsClaim ? '/api/admin/auth/claim' : '/api/admin/auth/login';
}

export default function PartnerAuthCard({
  needsFirstRunClaim,
  onClaimedFirstRunAdmin,
  onAuthenticated,
}: PartnerAuthCardProps) {
  const [authTab, setAuthTab] = useState<'register' | 'login' | 'admin'>('register');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const switchTab = (nextTab: 'register' | 'login' | 'admin') => {
    setAuthTab(nextTab);
    setAuthError(null);
  };

  const handleGoogleSignIn = async (requireAdmin: boolean) => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const session = await ensureFirebaseUserSession(
        cred.user,
        authTab === 'register' ? orgName : undefined
      );

      if (requireAdmin && session.role !== 'admin') {
        await signOut(auth);
        setAuthError(
          `Signed in as ${cred.user.email || 'this account'}, which is not authorized as Platform Admin.`
        );
        return;
      }

      onAuthenticated(`${FIREBASE_TOKEN_PREFIX}${cred.user.uid}`, session);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in was cancelled. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up blocked by browser. Please allow pop-ups for this site and retry.');
      } else {
        setAuthError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not complete Google sign-in. Please try again.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);

    try {
      const endpoint = getAuthEndpoint(authTab, needsFirstRunClaim);
      const body =
        authTab === 'register'
          ? { organizationName: orgName.trim(), email: email.trim(), password }
          : authTab === 'login'
          ? { email: email.trim(), password }
          : { passcode: adminPasscode };

      const res = await safeFetchJson<{
        ok?: boolean;
        token?: string;
        session?: PartnerSession;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (res.networkUnreachable) {
        if (authTab === 'register') {
          const fallback = await localRegisterPartner({
            organizationName: orgName,
            email,
            password,
          });
          if (!fallback.ok || !fallback.token || !fallback.session) {
            setAuthError(fallback.error || 'Could not create partner account.');
            return;
          }
          onAuthenticated(fallback.token, fallback.session);
          setPassword('');
          return;
        }
        if (authTab === 'login') {
          const fallback = await localLoginPartner({ email, password });
          if (!fallback.ok || !fallback.token || !fallback.session) {
            setAuthError(fallback.error || 'Invalid email or password.');
            return;
          }
          onAuthenticated(fallback.token, fallback.session);
          setPassword('');
          return;
        }
        setAuthError('Passcode server is offline here — use "Sign In with Google (Admin)" above.');
        return;
      }

      if (!res.ok || !res.data?.ok || !res.data.token || !res.data.session) {
        setAuthError(res.error || res.data?.error || 'Authentication failed.');
        return;
      }

      if (authTab === 'admin' && needsFirstRunClaim) {
        onClaimedFirstRunAdmin();
      }
      onAuthenticated(res.data.token, res.data.session);
      setPassword('');
      setAdminPasscode('');
    } finally {
      setAuthBusy(false);
    }
  };

  const heading =
    authTab === 'register'
      ? 'Register Your Theater or Venue'
      : authTab === 'login'
      ? 'Partner Console Sign In'
      : 'Platform Admin Console';

  const subtitle =
    authTab === 'register'
      ? 'Create an organizer account to list your screens, football grounds, and custom ticket tiers.'
      : authTab === 'login'
      ? 'Access your existing venue listings and update showtimes or ticket pricing.'
      : 'Sign in with your authorized Google Admin account (or master passcode) to moderate all venues.';

  const submitBtnTestId =
    authTab === 'admin'
      ? needsFirstRunClaim
        ? 'admin-claim-btn'
        : 'admin-login-btn'
      : 'partner-auth-submit-btn';

  const submitLabel = authBusy
    ? 'Signing in...'
    : authTab === 'register'
    ? 'Create Partner Account'
    : authTab === 'login'
    ? 'Sign In to Partner Studio'
    : needsFirstRunClaim
    ? 'Claim Admin Console'
    : 'Unlock with Passcode';

  return (
    <div className="mx-auto max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg">
      <div className="border-b border-slate-200 bg-slate-50 px-6 py-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/70 p-1">
          <button
            type="button"
            data-testid="tab-partner-register"
            onClick={() => switchTab('register')}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              authTab === 'register'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Partner Sign Up
          </button>
          <button
            type="button"
            data-testid="tab-partner-login"
            onClick={() => switchTab('login')}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              authTab === 'login'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Partner Sign In
          </button>
          <button
            type="button"
            data-testid="tab-admin-auth"
            onClick={() => switchTab('admin')}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              authTab === 'admin'
                ? 'bg-slate-950 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Admin Access
          </button>
        </div>
      </div>

      <div className="space-y-4 px-6 py-6">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950">{heading}</h2>
          <p className="mt-1 text-xs text-slate-600">{subtitle}</p>
        </div>

        {authError && (
          <div
            role="alert"
            data-testid="partner-auth-error"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {authError}
          </div>
        )}

        {/* Primary Cloud Auth via Firebase Google Sign-In */}
        <button
          type="button"
          data-testid="google-signin-btn"
          disabled={authBusy}
          onClick={() => void handleGoogleSignIn(authTab === 'admin')}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-slate-950 px-5 py-3 text-sm font-bold text-white shadow-xs hover:bg-slate-800 disabled:bg-slate-300 transition-colors cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <span>
            {authBusy
              ? 'Connecting...'
              : authTab === 'admin'
              ? 'Sign In with Google (Admin)'
              : 'Continue with Google'}
          </span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="mx-3 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {authTab === 'admin' ? 'Or Admin Passcode' : 'Or Email & Password'}
          </span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {authTab === 'register' && (
            <div>
              <label htmlFor="partner-org" className="block text-xs font-semibold text-slate-800">
                Theater / Organization Name
              </label>
              <input
                id="partner-org"
                data-testid="partner-org-input"
                type="text"
                required
                minLength={2}
                placeholder="e.g. Regal IMAX Cinemas"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          )}

          {(authTab === 'register' || authTab === 'login') && (
            <>
              <div>
                <label htmlFor="partner-email" className="block text-xs font-semibold text-slate-800">
                  Work Email
                </label>
                <input
                  id="partner-email"
                  data-testid="partner-email-input"
                  type="email"
                  required
                  placeholder="bookings@regalcinemas.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="partner-password"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Password (min 6 characters)
                </label>
                <input
                  id="partner-password"
                  data-testid="partner-password-input"
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </>
          )}

          {authTab === 'admin' && (
            <div>
              <label htmlFor="admin-passcode" className="block text-xs font-semibold text-slate-800">
                {needsFirstRunClaim ? 'Choose Master Admin Passcode' : 'Master Admin Passcode'}
              </label>
              <input
                id="admin-passcode"
                data-testid={needsFirstRunClaim ? 'admin-claim-input' : 'admin-login-input'}
                type="password"
                required
                minLength={6}
                placeholder="Enter admin passcode (min 6 chars)"
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          )}

          <button
            type="submit"
            data-testid={submitBtnTestId}
            disabled={authBusy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-500 disabled:bg-slate-300 transition-colors cursor-pointer"
          >
            {authTab === 'register' ? (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{submitLabel}</span>
          </button>

          <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              Cloud-backed via Firebase Auth &amp; Firestore — no OTP or extra setup needed.
            </span>
          </p>
        </form>
      </div>
    </div>
  );
}
