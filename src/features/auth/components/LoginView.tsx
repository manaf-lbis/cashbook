'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Mail, Lock, ArrowRight, ShieldCheck, Sun, Moon } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { useToast, useTheme } from '@/components/providers/Providers';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';

export function LoginView() {
  const router = useRouter();
  const { showToast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<'otp' | 'password'>('password');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrors({ email: 'Please enter a valid email address' });
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const res = await apiClient.post<{ message: string; otp?: string }>('/api/v1/auth/send-otp', {
        email: email.trim(),
      });
      setOtpSent(true);
      if (res.otp) setDevOtp(res.otp);
      showToast(res.message || 'Verification code sent', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send OTP';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setErrors({ otp: 'Enter the 6-digit verification code' });
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await apiClient.post('/api/v1/auth/verify-otp', { email: email.trim(), otp: otp.trim() });
      showToast('Signed in successfully', 'success');
      router.push('/');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid OTP';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const nextErrs: Record<string, string> = {};
    if (!username.trim()) nextErrs.username = 'Username or email is required';
    if (!password) nextErrs.password = 'Password is required';
    if (Object.keys(nextErrs).length > 0) {
      setErrors(nextErrs);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      await apiClient.post('/api/v1/auth/login', { username: username.trim(), password });
      showToast('Signed in successfully', 'success');
      router.push('/');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 relative">
      <button
        type="button"
        onClick={(e) => toggleTheme(e)}
        aria-label="Toggle theme"
        className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-zinc-600 dark:text-zinc-300 hover:bg-muted cursor-pointer transition-colors"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-xl shadow-zinc-950/[0.04] dark:shadow-none">
        <div className="flex items-center gap-3 mb-7">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-xs font-extrabold tracking-wide text-white shadow-sm">
            CSC
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
              CSC CashBook
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              CSC Ammaveedu — Sign in to your ledger
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 mb-6">
          {(
            [
              { id: 'password', label: 'Password' },
              { id: 'otp', label: 'Email OTP' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setErrors({});
                setAuthError(null);
              }}
              className="relative min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer"
            >
              {mode === tab.id && (
                <motion.div
                  layoutId="login-mode-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-surface shadow-sm"
                />
              )}
              <span
                className={`relative z-10 ${
                  mode === tab.id ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {tab.label}
              </span>
            </button>
          ))}
        </div>

        <Alert variant="error" message={authError} className="mb-4" />

        {mode === 'otp' ? (
          !otpSent ? (
            <form noValidate onSubmit={handleSendOtp} className="space-y-4">
              <Input
                label="Authorized Email"
                type="email"
                placeholder="admin@shop.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors({});
                }}
                error={errors.email}
              />
              <Button type="submit" isLoading={loading} className="w-full">
                <Mail className="h-4 w-4" />
                Send Verification Code
              </Button>
            </form>
          ) : (
            <form noValidate onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
                <span>Code sent to {email}</span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp('');
                    setDevOtp(null);
                    setAuthError(null);
                  }}
                  className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                >
                  Change
                </button>
              </div>
              {devOtp && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-400 font-mono">
                  Dev OTP: {devOtp}
                </div>
              )}
              <Input
                label="6-Digit Verification Code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, ''));
                  if (errors.otp) setErrors({});
                }}
                error={errors.otp}
                className="font-mono tracking-[0.3em] text-center text-base"
              />
              <Button type="submit" isLoading={loading} className="w-full">
                <ShieldCheck className="h-4 w-4" />
                Verify &amp; Sign In
              </Button>
            </form>
          )
        ) : (
          <form noValidate onSubmit={handlePasswordLogin} className="space-y-4">
            <Input
              label="Username or Email"
              type="text"
              placeholder="loginktkd@gmail.com"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (errors.username) setErrors((p) => ({ ...p, username: '' }));
              }}
              error={errors.username}
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: '' }));
              }}
              error={errors.password}
            />
            <Button type="submit" isLoading={loading} className="w-full">
              <Lock className="h-4 w-4" />
              Sign In
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
