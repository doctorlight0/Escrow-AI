import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Cpu, KeyRound, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fadeUp } from '../animations/variants';

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { login, register, loginDemo } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        notify('Signed in successfully', 'success');
      } else {
        await register(email, name, password);
        notify('Account created', 'success');
      }
      navigate('/dashboard');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Authentication failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setSubmitting(true);
    try {
      await loginDemo();
      notify('Entered Demo Mode', 'success');
      navigate('/dashboard');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Demo login failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-obsidian flex items-center justify-center px-4 py-12 bg-radial-glow">
      <motion.div {...fadeUp} className="w-full max-w-md glass-card rounded-2xl p-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-semibold text-white">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
              <Cpu className="w-4 h-4 text-white" />
            </span>
            EscrowAI
          </Link>
          <span className="text-xs text-slate-400">Developer Access</span>
        </div>

        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'login' ? 'Sign in to workspace' : 'Create developer account'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Authentication is isolated from AI provider credentials.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDemo}
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
        >
          <Sparkles className="w-4 h-4 text-cyan-400" />
          Continue in Demo Mode (No Account Needed)
        </button>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-white/10" />
          <span className="flex-shrink mx-3 text-xs text-slate-500 uppercase">or email</span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Lovelace"
                className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@stellar.org"
              className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <KeyRound className="w-4 h-4" />
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="p-3 rounded-xl bg-surface/60 border border-white/10 text-xs text-slate-400 flex items-start gap-2.5">
          <Wallet className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-300">Stellar Wallet Auth (Planned):</strong> Architecture
            supports SEP-10 / Freighter sign-in in a future release. Not active in this MVP.
          </span>
        </div>

        <div className="text-center text-xs text-slate-400">
          {mode === 'login' ? (
            <>
              Need an account?{' '}
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-indigo-400 hover:underline"
              >
                Register
              </button>
            </>
          ) : (
            <>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-indigo-400 hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
