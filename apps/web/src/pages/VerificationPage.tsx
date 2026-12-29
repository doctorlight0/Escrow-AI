import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { ProjectRecord } from '../types';
import { fadeUp } from '../animations/variants';
import { StellarLoader } from '../components/StellarLoader';

export default function VerificationPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    if (!projectId) return;
    api
      .getProject(projectId)
      .then((res) => setProject(res.project))
      .catch((err) => notify(err instanceof Error ? err.message : 'Load failed', 'error'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const handleRun = async () => {
    if (!project) return;
    setRunning(true);
    try {
      const res = await api.runVerification(project.id);
      setProject(res.project);
      notify(res.project.verification?.summary || 'Verification completed', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto px-4 py-10">
          <div className="glass-card rounded-2xl p-12">
            <StellarLoader label="Loading verification report…" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (!project) {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto px-4 py-12 text-center text-slate-400">
          Project not found.
        </div>
      </AppLayout>
    );
  }

  const report = project.verification;

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to={`/projects/${project.id}`}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Workspace
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white">Verification & Security Report</h1>
              {report && <StatusBadge status={report.overallStatus} />}
            </div>
          </div>

          <button
            onClick={handleRun}
            disabled={running || project.files.length === 0}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Checks...' : 'Run Verification'}
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-xs text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong>Security Disclaimer:</strong> Automated compilation, tests, and static rule
            checks reduce risk, but they do not guarantee security and are{' '}
            <strong>not a substitute for a formal security audit</strong>.
          </div>
        </div>

        {!report ? (
          <div className="glass-card rounded-2xl p-10 text-center space-y-3">
            <ShieldCheck className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-slate-300 font-medium">Verification has not been executed yet.</p>
            <p className="text-xs text-slate-400">
              {project.files.length === 0
                ? 'Generate code in the workspace first, then run verification.'
                : 'Click "Run Verification" to execute real compiler, type-check, test, and security checks.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-white">{report.summary}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Executed at {new Date(report.timestamp).toLocaleString()}
                </div>
              </div>
              <StatusBadge status={report.overallStatus} />
            </div>

            <div className="space-y-3">
              {report.checks.map((check) => (
                <div key={check.name} className="glass-card rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-sm text-white">{check.name}</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-400">
                        {check.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 font-mono">
                        {check.executionTimeMs}ms
                      </span>
                      <StatusBadge status={check.status} />
                    </div>
                  </div>

                  <pre className="p-3 rounded-xl bg-abyss/90 border border-white/10 text-xs font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                    {check.output}
                  </pre>

                  {check.errors.length > 0 && (
                    <div className="space-y-1">
                      {check.errors.map((e, i) => (
                        <div key={i} className="text-xs text-rose-300 bg-rose-500/10 px-3 py-1.5 rounded-lg">
                          {e}
                        </div>
                      ))}
                    </div>
                  )}

                  {check.warnings.length > 0 && (
                    <div className="space-y-1">
                      {check.warnings.map((w, i) => (
                        <div key={i} className="text-xs text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-lg">
                          {w}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {project.verificationHistory.length > 1 && (
              <div className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Verification History</h2>
                <div className="space-y-2">
                  {project.verificationHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-white/5 last:border-0"
                    >
                      <span className="text-slate-300">{h.summary}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">
                          {new Date(h.timestamp).toLocaleTimeString()}
                        </span>
                        <StatusBadge status={h.overallStatus} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </AppLayout>
  );
}
