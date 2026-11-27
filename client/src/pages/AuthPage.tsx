import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from '../components/ui/primitives';

export function AuthPage() {
  const [params] = useSearchParams();
  const initialMode = params.get('mode') === 'signup' ? 'signup' : 'login';
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const { login, signup, loginWithGoogle, enterDemoMode, status } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        navigate('/dashboard');
      } else if (mode === 'signup') {
        await signup(email, password, fullName);
        navigate('/onboarding');
      } else {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, new_password: password || undefined }),
        });
        setInfo(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setBusy(true);
    setError('');
    try {
      await enterDemoMode();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start demo');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.12),_transparent_55%)]">
      <div className="w-full max-w-md space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to CampusPilot AI
        </Link>

        <Card className="p-2">
          <CardHeader>
            <div className="flex items-center gap-2 mb-2">
              <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-display font-bold">CampusPilot AI</span>
            </div>
            <CardTitle>
              {mode === 'login'
                ? 'Welcome back, student'
                : mode === 'signup'
                  ? 'Create your student account'
                  : 'Reset your password'}
            </CardTitle>
            <CardDescription>
              {status?.supabaseConfigured
                ? 'Secured with Supabase Authentication'
                : 'Local workspace auth active (configure Supabase env vars for cloud SSO)'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            {info && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    required
                    placeholder="e.g. Priya Sharma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">University Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  placeholder="you@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">
                  {mode === 'reset' ? 'New Password (for local reset)' : 'Password'}
                </Label>
                <Input
                  id="password"
                  type="password"
                  required={mode !== 'reset'}
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={busy}>
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account & Continue'
                      : 'Send / Apply Reset'}
              </Button>
            </form>

            {status?.supabaseConfigured && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() =>
                  loginWithGoogle().catch((e) => setError(e.message))
                }
              >
                Continue with Google
              </Button>
            )}

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-card px-2 text-muted-foreground">Or explore instantly</span>
              </div>
            </div>

            <Button variant="secondary" className="w-full" onClick={handleDemo} disabled={busy}>
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Launch Buildathon Demo Mode
            </Button>

            <div className="flex items-center justify-between text-xs text-muted-foreground pt-2">
              {mode !== 'login' ? (
                <button type="button" onClick={() => setMode('login')} className="hover:text-foreground">
                  Already have an account? Log in
                </button>
              ) : (
                <button type="button" onClick={() => setMode('signup')} className="hover:text-foreground">
                  Need an account? Sign up
                </button>
              )}
              {mode !== 'reset' && (
                <button type="button" onClick={() => setMode('reset')} className="hover:text-foreground">
                  Forgot password?
                </button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
