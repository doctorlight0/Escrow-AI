import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Code2,
  FileCode2,
  FolderPlus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { TiltCard } from '../components/TiltCard';
import { StellarLoader } from '../components/StellarLoader';
import { StellarFallbackVisual } from '../components/StellarFallbackVisual';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../context/WalletContext';
import type { ProjectRecord } from '../types';
import { fadeUp } from '../animations/variants';

const StellarNetwork3D = lazy(() => import('../components/StellarNetwork3D'));

function projectProgress(p: ProjectRecord): number {
  const steps = [
    true,
    Boolean(p.specification) || p.activities.some((a) => a.stage === 'clarify'),
    Boolean(p.specification?.approved),
    Boolean(p.architecture),
    p.files.length > 0,
    Boolean(p.verification),
  ];
  return steps.filter(Boolean).length / steps.length;
}

function ProgressRing({ value }: { value: number }) {
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div className="relative w-14 h-14 shrink-0 flex items-center justify-center" aria-label={`Pipeline progress ${Math.round(clamped * 100)}%`}>
      <svg viewBox="0 0 52 52" className="w-14 h-14 -rotate-90">
        <circle cx="26" cy="26" r={radius} fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth="4" />
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke="url(#progressGrad)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          className="transition-all duration-700"
        />
        <defs>
          <linearGradient id="progressGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute text-[10px] font-mono text-slate-200">
        {Math.round(clamped * 100)}%
      </span>
    </div>
  );
}

export default function DashboardPage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiInfo, setAiInfo] = useState<{ name: string; isDemo: boolean } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { notify } = useToast();
  const { user } = useAuth();
  const wallet = useWallet();

  const load = async () => {
    setLoading(true);
    try {
      const [projRes, healthRes] = await Promise.all([api.listProjects(), api.health()]);
      setProjects(projRes.projects);
      setAiInfo(healthRes.aiProvider);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = (id: string, name: string) => {
    setDeleteConfirm({ id, name });
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteConfirm.id);
      setProjects((prev) => prev.filter((p) => p.id !== deleteConfirm.id));
      notify(`Deleted "${deleteConfirm.name}"`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setDeleting(false);
      setDeleteConfirm(null);
    }
  };

  const stats = useMemo(
    () => ({
      total: projects.length,
      verified: projects.filter((p) => p.verification?.overallStatus === 'passed').length,
      files: projects.reduce((sum, p) => sum + p.files.length, 0),
    }),
    [projects]
  );

  const recentActivities = projects
    .flatMap((p) => p.activities.map((a) => ({ ...a, projectName: p.name, projectId: p.id })))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 6);

  const displayAddress = wallet.address ?? user?.walletAddress ?? null;

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Developer Dashboard
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Manage Soroban smart contracts and Stellar TypeScript plugins from spec to verification.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {aiInfo && (
              <span className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-white/10 text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                {aiInfo.isDemo ? 'Deterministic AI Engine' : aiInfo.name}
              </span>
            )}
            <Link
              to="/projects/new"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-medium shadow-lg shadow-indigo-500/20"
            >
              <FolderPlus className="w-4 h-4" />
              New Project
            </Link>
          </div>
        </div>

        {/* 3D Orbital Banner */}
        <div className="scene-frame rounded-3xl h-[210px] sm:h-[230px] relative">
          <div className="absolute inset-0">
            <Suspense fallback={<StellarFallbackVisual variant="banner" />}>
              <StellarNetwork3D variant="banner" />
            </Suspense>
          </div>
          <div className="absolute inset-0 p-5 sm:p-6 flex flex-col justify-between pointer-events-none">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-cyan-300 bg-obsidian/60 border border-cyan-500/25 backdrop-blur px-2.5 py-1 rounded-full">
                  <ShieldCheck className="w-3 h-3" /> Stellar Workspace · SEP-10 Session
                </span>
                {displayAddress && (
                  <div className="flex items-center gap-2 text-xs text-slate-300 bg-obsidian/50 backdrop-blur rounded-lg px-2.5 py-1.5 w-fit border border-white/10">
                    <Wallet className="w-3.5 h-3.5 text-indigo-300" />
                    <span className="font-mono" title={displayAddress}>
                      {displayAddress.slice(0, 8)}…{displayAddress.slice(-6)}
                    </span>
                    {wallet.connected && (
                      <span
                        className={`text-[10px] uppercase tracking-wider ${
                          wallet.isTestnet ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {wallet.network ?? 'unknown'}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="hidden sm:grid grid-cols-3 gap-2">
                {[
                  { label: 'Projects', value: stats.total },
                  { label: 'Verified', value: stats.verified },
                  { label: 'Files', value: stats.files },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="min-w-[78px] rounded-xl bg-obsidian/55 backdrop-blur border border-white/10 px-3 py-2 text-center"
                  >
                    <div className="text-lg font-bold text-white leading-none">{s.value}</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>SOROBAN · STELLAR TESTNET</span>
              <span className="text-indigo-300 hidden sm:inline">3D PIPELINE ORBIT</span>
            </div>
          </div>
        </div>

        {/* Project Types Overview */}
        <div className="grid md:grid-cols-2 gap-4">
          <Link
            to="/projects/new?type=soroban_contract"
            className="glass-card card-3d rounded-2xl p-5 hover:border-blue-500/40 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                  <FileCode2 className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">Soroban Smart Contract</h2>
                  <p className="text-xs text-slate-400">Rust · soroban-sdk · Cargo tests</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400 transition-colors" />
            </div>
          </Link>

          <Link
            to="/projects/new?type=stellar_plugin"
            className="glass-card card-3d rounded-2xl p-5 hover:border-cyan-500/40 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center">
                  <Code2 className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">Stellar Plugin / Integration</h2>
                  <p className="text-xs text-slate-400">TypeScript · @stellar/stellar-sdk · Vitest</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
          </Link>
        </div>

        {/* Main Grid: Projects & Activity */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="text-lg font-semibold text-white">Recent Projects</h2>
            {loading ? (
              <div className="glass-card rounded-2xl p-10 space-y-4">
                <StellarLoader label="Loading your Stellar projects…" />
                <div className="space-y-3">
                  {[1, 2].map((i) => (
                    <div key={i} className="h-16 rounded-xl bg-surface/60 animate-pulse border border-white/5" />
                  ))}
                </div>
              </div>
            ) : projects.length === 0 ? (
              <div className="glass-card rounded-2xl p-8 text-center space-y-3">
                <span className="orbital-emblem w-14 h-14 mx-auto block" aria-hidden="true" />
                <p className="text-slate-300 font-medium">No projects yet</p>
                <p className="text-sm text-slate-400">
                  Create your first Soroban contract or Stellar plugin to start the guided AI workflow.
                </p>
                <Link
                  to="/projects/new"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
                >
                  <FolderPlus className="w-4 h-4" /> Create Project
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {projects.map((p) => (
                  <TiltCard key={p.id} className="glass-card rounded-2xl" intensity={3}>
                    <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <ProgressRing value={projectProgress(p)} />
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/projects/${p.id}`}
                              className="font-semibold text-white hover:text-indigo-300 transition-colors"
                            >
                              {p.name}
                            </Link>
                            <StatusBadge status={p.status} />
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-300">
                              {p.type === 'soroban_contract' ? 'Rust / Soroban' : 'TS / Plugin'}
                            </span>
                            {p.verification && (
                              <StatusBadge status={p.verification.overallStatus} />
                            )}
                          </div>
                          <p className="text-xs text-slate-400 line-clamp-2">{p.description}</p>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-3">
                            <span>Pattern: {p.pattern}</span>
                            <span>Network: {p.targetNetwork}</span>
                            <span>Files: {p.files.length}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <Link
                          to={`/projects/${p.id}`}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-medium"
                        >
                          Open Workspace
                        </Link>
                        <Link
                          to={`/projects/${p.id}/verify`}
                          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Verify
                        </Link>
                        <button
                          onClick={() => handleDelete(p.id, p.name)}
                          className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          title="Delete project"
                          aria-label={`Delete project ${p.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </TiltCard>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Activity & Onboarding */}
          <div className="lg:col-span-4 space-y-6">
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" /> Recent Activity
              </h2>
              {recentActivities.length === 0 ? (
                <p className="text-xs text-slate-400">No recent pipeline activity.</p>
              ) : (
                <div className="space-y-3">
                  {recentActivities.map((act) => (
                    <div key={act.id} className="border-l-2 border-indigo-500/40 pl-3 py-0.5">
                      <div className="text-xs font-medium text-slate-200">{act.projectName}</div>
                      <div className="text-xs text-slate-400">{act.message}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {new Date(act.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-2.5">
              <h3 className="text-sm font-semibold text-white">Onboarding Guide</h3>
              <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside">
                <li>Choose Soroban Contract or Stellar Plugin.</li>
                <li>Run Clarification & review the Zod Specification.</li>
                <li>Approve the Specification to unlock Code Generation.</li>
                <li>Run Verification to execute real compiler & test checks.</li>
              </ol>
            </div>
          </div>
        </div>

        {deleteConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteConfirm(null)} />
            <div className="bg-abyss border border-white/10 rounded-2xl p-6 max-w-md w-full shadow-2xl relative">
              <h3 className="font-semibold text-white mb-1">Delete project?</h3>
              <p className="text-sm text-slate-400 mb-4">
                Delete <strong className="text-white">{deleteConfirm.name}</strong>? This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  disabled={deleting}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm font-medium disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={deleting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </AppLayout>
  );
}
