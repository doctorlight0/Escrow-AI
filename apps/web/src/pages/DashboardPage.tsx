import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { ProjectRecord } from '../types';
import { fadeUp } from '../animations/variants';

export default function DashboardPage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiInfo, setAiInfo] = useState<{ name: string; isDemo: boolean } | null>(null);
  const { notify } = useToast();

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

  const handleDelete = async (id: string, name: string) => {
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      notify(`Deleted "${name}"`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const recentActivities = projects
    .flatMap((p) => p.activities.map((a) => ({ ...a, projectName: p.name, projectId: p.id })))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 6);

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">Developer Dashboard</h1>
            <p className="text-sm text-slate-400 mt-1">
              Manage Soroban smart contracts and Stellar TypeScript plugins from spec to verification.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {aiInfo && (
              <span className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-white/10 text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                {aiInfo.isDemo ? 'Demo AI Engine' : aiInfo.name}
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

        {/* Project Types Overview */}
        <div className="grid md:grid-cols-2 gap-4">
          <Link
            to="/projects/new?type=soroban_contract"
            className="glass-card rounded-2xl p-5 hover:border-blue-500/40 transition-colors group"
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
            className="glass-card rounded-2xl p-5 hover:border-cyan-500/40 transition-colors group"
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
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div key={i} className="h-28 rounded-2xl bg-surface/60 animate-pulse border border-white/5" />
                ))}
              </div>
            ) : projects.length === 0 ? (
              <div className="glass-card rounded-2xl p-8 text-center space-y-3">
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
                  <div
                    key={p.id}
                    className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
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
                      <div className="text-[11px] text-slate-500 flex items-center gap-3">
                        <span>Pattern: {p.pattern}</span>
                        <span>Network: {p.targetNetwork}</span>
                        <span>Files: {p.files.length}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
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
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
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
      </motion.div>
    </AppLayout>
  );
}
