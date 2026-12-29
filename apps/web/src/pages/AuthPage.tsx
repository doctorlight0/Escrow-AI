import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import { fadeUp } from '../animations/variants';
import { StellarFallbackVisual } from '../components/StellarFallbackVisual';
import { StellarLoader } from '../components/StellarLoader';

const StellarNetwork3D = lazy(() => import('../components/StellarNetwork3D'));

type FlowStage = 'idle' | 'connecting' | 'challenge' | 'signing' | 'verifying';

const STAGE_LABELS: Record<Exclude<FlowStage, 'idle'>, string> = {
  connecting: 'Connecting to Freighter…',
  challenge: 'Requesting SEP-10 challenge…',
  signing: 'Waiting for wallet signature…',
  verifying: 'Verifying signature on server…',
};

function shorten(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

export default function AuthPage() {
  const { user, verifyWalletChallenge } = useAuth();
  const wallet = useWallet();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [stage, setStage] = useState<FlowStage>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

  const busy = stage !== 'idle';

  const handleWalletAuth = async () => {
    if (busy) return;
    setError(null);
    try {
      let address = wallet.connected ? wallet.address : null;
      let passphrase = wallet.connected ? wallet.networkPassphrase : null;

      if (!address) {
        setStage('connecting');
        const conn = await wallet.connect();
        if (!conn.ok || !conn.address) {
          setError(conn.error ?? 'Wallet connection failed.');
          return;
        }
        address = conn.address;
        passphrase = conn.networkPassphrase ?? null;
      }

      if (!passphrase) {
        setError('Could not determine your wallet network. Open Freighter and try again.');
        return;
      }

      setStage('challenge');
      const challenge = await api.getChallenge(address);

      if (passphrase !== challenge.networkPassphrase) {
        setError(
          `Network mismatch: Freighter is on "${wallet.network ?? 'an unsupported network'}", but EscrowAI requires the configured Stellar network (${challenge.networkPassphrase.split(';')[0].trim()}). Switch networks in Freighter and retry.`
        );
        return;
      }

      setStage('signing');
      const signRes = await wallet.signTransaction(challenge.transaction, challenge.networkPassphrase);
      if (!signRes.ok || !signRes.signedTxXdr) {
        setError(signRes.error ?? 'Challenge signing was cancelled.');
        return;
      }

      setStage('verifying');
      await verifyWalletChallenge(signRes.signedTxXdr);
      notify('Stellar wallet verified — session started', 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet authentication failed.');
    } finally {
      setStage('idle');
    }
  };

  const handleDisconnect = () => {
    wallet.disconnect();
    setError(null);
    notify('Wallet disconnected', 'info');
  };

  return (
    <div className="min-h-screen bg-obsidian relative overflow-hidden flex items-center justify-center px-4 py-10 sm:py-14 bg-radial-glow">
      <div className="absolute inset-0 bg-grid-pattern bg-[size:52px_52px] opacity-25 pointer-events-none" />
      <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-indigo-600/15 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

      <motion.div
        {...fadeUp}
        className="relative w-full max-w-5xl glass-card rounded-3xl overflow-hidden grid lg:grid-cols-12"
      >
        {/* Left: wallet auth flow */}
        <div className="lg:col-span-7 p-7 sm:p-10 space-y-7">
          <div className="flex items-center justify-between gap-4">
            <Link to="/" className="flex items-center gap-2.5 font-semibold text-white">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
                <Cpu className="w-4 h-4 text-white" />
              </span>
              <span className="text-lg tracking-tight">EscrowAI</span>
            </Link>
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-1 rounded-full">
              <ShieldCheck className="w-3 h-3" /> SEP-10 Verified
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-white tracking-tight">Connect your Stellar wallet</h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-lg">
              Your wallet is your EscrowAI identity. Sign a short-lived SEP-10 challenge in Freighter
              to prove ownership and open your workspace — no forms, no codes to remember, and your
              secret key never leaves your wallet.
            </p>
          </div>

          {/* Connected wallet panel */}
          {wallet.connected && wallet.address ? (
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="orbital-emblem w-10 h-10 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">Stellar account</div>
                    <div className="font-mono text-sm text-white truncate" title={wallet.address}>
                      {shorten(wallet.address)}
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border ${
                    wallet.isTestnet
                      ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                      : 'text-amber-300 bg-amber-500/10 border-amber-500/25'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      wallet.isTestnet ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {wallet.network ?? 'Unknown network'}
                </span>
              </div>
              {!wallet.isTestnet && (
                <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                  Freighter is not on Stellar Testnet. Switch to Testnet in the extension before
                  authenticating.
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleWalletAuth}
                  disabled={busy}
                  className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  {busy ? STAGE_LABELS[stage as Exclude<FlowStage, 'idle'>] : 'Sign SEP-10 Challenge'}
                  {!busy && <ArrowRight className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={busy}
                  className="py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 font-medium transition-colors disabled:opacity-50"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleWalletAuth}
                disabled={busy || wallet.loading}
                className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:via-indigo-500 hover:to-violet-500 text-white text-sm font-semibold flex items-center justify-center gap-2.5 shadow-xl shadow-indigo-500/25 transition-all disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                    {STAGE_LABELS[stage as Exclude<FlowStage, 'idle'>]}
                  </>
                ) : (
                  <>
                    <Wallet className="w-4 h-4" />
                    Continue with Stellar Wallet
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              {!wallet.installed && !wallet.loading && (
                <div className="rounded-xl border border-white/10 bg-abyss/70 p-3.5 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-400">Need a Stellar wallet?</span>
                  <a
                    href="https://www.freighter.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-300 hover:text-cyan-200 font-medium inline-flex items-center gap-1"
                  >
                    Install Freighter <ArrowRight className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {busy && (
            <div className="flex items-center gap-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 px-4 py-3">
              <StellarLoader compact label="Authenticating" />
              <div className="text-xs text-slate-300">
                <div className="font-medium text-slate-200">
                  {STAGE_LABELS[stage as Exclude<FlowStage, 'idle'>]}
                </div>
                <div className="text-slate-500">Approve the SEP-10 challenge in Freighter.</div>
              </div>
            </div>
          )}

          {/* SEP-10 how it works */}
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              {
                icon: Sparkles,
                title: '1. Challenge',
                desc: 'Server issues a short-lived, single-use Stellar transaction.',
              },
              {
                icon: Wallet,
                title: '2. Sign',
                desc: 'Your wallet signs the challenge locally with your account key.',
              },
              {
                icon: ShieldCheck,
                title: '3. Verify',
                desc: 'Server verifies the signature and starts an HttpOnly session.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="rounded-xl border border-white/10 bg-abyss/60 p-3.5 space-y-1.5"
                >
                  <Icon className="w-4 h-4 text-cyan-400" />
                  <div className="text-xs font-semibold text-white">{step.title}</div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">{step.desc}</div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Verified Stellar account identity · challenge expiry and replay protection · secure
            server session
          </div>
        </div>

        {/* Right: 3D visual */}
        <div className="lg:col-span-5 relative min-h-[300px] lg:min-h-[560px] scene-frame flex items-center justify-center p-4">
          <Suspense fallback={<StellarFallbackVisual variant="auth" />}>
            <StellarNetwork3D variant="auth" />
          </Suspense>
          <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-[10px] font-mono text-slate-400 pointer-events-none">
            <span>STELLAR · SEP-10</span>
            <span className="text-cyan-300">WALLET-ONLY ACCESS</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
