import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api, ApiError } from '../services/api';
import { Button } from '../components/ui';

export function LoginPage() {
  const { login, setupAccount } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [webSetupEnabled, setWebSetupEnabled] = useState(false);

  useEffect(() => {
    api
      .authStatus()
      .then((s) => {
        setInitialized(s.initialized);
        setWebSetupEnabled(s.webSetupEnabled);
      })
      .catch(() => {
        setInitialized(true);
        setWebSetupEnabled(false);
      });
  }, []);

  const isSetupMode = initialized === false && webSetupEnabled;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    if (isSetupMode) {
      if (!setupToken.trim()) {
        setError('Please enter the one-time setup token from your server environment.');
        return;
      }
      if (password.length < 10) {
        setError('Password must be at least 10 characters long.');
        return;
      }
    }

    setSubmitting(true);
    setError('');
    try {
      if (isSetupMode) {
        await setupAccount(setupToken.trim(), username.trim(), password);
      } else {
        await login(username.trim(), password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to complete request. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-dvh flex flex-col justify-center px-5 py-10 safe-top safe-bottom"
      style={{ backgroundColor: 'var(--bg-main)' }}
    >
      <div className="w-full max-w-sm mx-auto">
        <div className="mb-8 text-center">
          <div
            className="w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent-primary)',
            }}
          >
            {isSetupMode ? <UserPlus className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl font-bold tracking-tight">MYFIN</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {isSetupMode
              ? 'One-time personal account setup'
              : 'Understand where your money goes, with minimal effort.'}
          </p>
        </div>

        {initialized === false && !webSetupEnabled && (
          <div
            className="rounded-2xl border p-4 mb-5 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--color-warning-bg)',
              borderColor: 'var(--color-warning-border)',
              color: 'var(--color-warning)',
            }}
          >
            <strong>Account setup required:</strong> Run{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/20">npm run setup-user</code> on the
            server, or set <code className="px-1.5 py-0.5 rounded bg-black/20">MYFIN_SETUP_TOKEN</code> in
            Vercel environment variables to initialize your account here.
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {isSetupMode && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="myfin-setup-token"
                className="text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                One-Time Setup Token (MYFIN_SETUP_TOKEN)
              </label>
              <input
                id="myfin-setup-token"
                name="setupToken"
                type="password"
                autoComplete="off"
                enterKeyHint="next"
                required
                value={setupToken}
                onChange={(e) => {
                  setSetupToken(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter your Vercel setup token"
                className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="myfin-username"
              className="text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Username
            </label>
            <input
              id="myfin-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError('');
              }}
              placeholder={isSetupMode ? 'Choose your username (3-32 chars)' : 'Enter your username'}
              className="w-full min-h-[48px] px-3.5 rounded-xl border outline-none"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-subtle)',
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="myfin-password"
              className="text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isSetupMode ? 'Password (min 10 characters)' : 'Password'}
            </label>
            <div className="relative flex items-center">
              <input
                id="myfin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                enterKeyHint="done"
                minLength={isSetupMode ? 10 : undefined}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={isSetupMode ? 'Create a strong password' : 'Enter your password'}
                className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 w-10 h-10 rounded-lg flex items-center justify-center"
                style={{ color: 'var(--text-secondary)' }}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--color-danger-bg)',
                borderColor: 'var(--color-danger-border)',
                color: 'var(--color-expense)',
              }}
            >
              {error}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full mt-1" disabled={submitting}>
            {submitting
              ? isSetupMode
                ? 'Creating account...'
                : 'Signing in...'
              : isSetupMode
                ? 'Create Account & Sign In'
                : 'Sign In'}
          </Button>
        </form>

        <div
          className="mt-6 flex items-center justify-center gap-2 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Private personal finance · Local OCR</span>
        </div>
      </div>
    </div>
  );
}
