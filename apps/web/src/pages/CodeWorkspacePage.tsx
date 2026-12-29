import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Bot, Check, Copy, FileCode2, ShieldAlert } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { GeneratedFile, ProjectRecord } from '../types';
import { fadeUp } from '../animations/variants';
import { StellarLoader } from '../components/StellarLoader';

export default function CodeWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [selectedFile, setSelectedFile] = useState<GeneratedFile | null>(null);
  const [copied, setCopied] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [reviewSummary, setReviewSummary] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'explain' | 'review' | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    if (!projectId) return;
    api
      .getProject(projectId)
      .then((res) => {
        setProject(res.project);
        const requested = searchParams.get('file');
        const initial =
          res.project.files.find((f) => f.path === requested) || res.project.files[0] || null;
        setSelectedFile(initial);
      })
      .catch((err) => notify(err instanceof Error ? err.message : 'Load failed', 'error'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const handleCopy = async () => {
    if (!selectedFile) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API is unavailable in this browser context.');
      }
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      notify(`Copied ${selectedFile.path}`, 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Copy failed', 'error');
    }
  };

  const handleExplain = async () => {
    if (!project || !selectedFile || busy) return;
    setBusy('explain');
    try {
      const res = await api.explainCode(selectedFile.path, selectedFile.content, project.type);
      setExplanation(
        `${res.data.summary}\n\n${res.data.stellarNotes.map((n) => `• ${n}`).join('\n')}`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Explain failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleReview = async () => {
    if (!project || project.files.length === 0 || busy) return;
    setBusy('review');
    try {
      const res = await api.reviewCode(
        project.files.map((f) => ({ path: f.path, content: f.content })),
        project.type
      );
      setReviewSummary(
        `${res.review.summary}\nStrengths: ${res.review.strengths.join('; ')}\nSecurity: ${res.security.summary}`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Review failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="max-w-7xl mx-auto px-4 py-10">
          <div className="glass-card rounded-2xl p-12">
            <StellarLoader label="Loading generated code…" />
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

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to={`/projects/${project.id}`}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Workspace
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-white">Generated Code Workspace</h1>
              <StatusBadge status={project.status} />
              {project.verification && <StatusBadge status={project.verification.overallStatus} />}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExplain}
              disabled={!selectedFile || Boolean(busy)}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 disabled:opacity-40"
            >
              <Bot className="w-3.5 h-3.5 text-cyan-400" />
              {busy === 'explain' ? 'Explaining…' : 'Explain File'}
            </button>
            <button
              onClick={handleReview}
              disabled={project.files.length === 0 || Boolean(busy)}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 disabled:opacity-40"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              {busy === 'review' ? 'Reviewing…' : 'AI Code Review'}
            </button>
          </div>
        </div>

        {project.files.length === 0 ? (
          <div className="glass-card rounded-2xl p-10 text-center space-y-3">
            <p className="text-slate-300 font-medium">No generated files yet.</p>
            <Link
              to={`/projects/${project.id}`}
              className="inline-block px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium"
            >
              Go to Workspace to Generate Code
            </Link>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-4">
            {/* File Explorer */}
            <aside className="lg:col-span-3 glass-card rounded-2xl p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Files ({project.files.length})
              </div>
              {project.files.map((file) => {
                const active = selectedFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    onClick={() => {
                      setSelectedFile(file);
                      setExplanation(null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-mono flex items-center gap-2 transition-colors ${
                      active
                        ? 'bg-indigo-600/25 border border-indigo-500/40 text-white'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">{file.path}</span>
                  </button>
                );
              })}
            </aside>

            {/* Code Viewer */}
            <section className="lg:col-span-9 space-y-4">
              {selectedFile && (
                <div className="glass-card rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-abyss/70">
                    <div>
                      <span className="text-xs font-mono text-white">{selectedFile.path}</span>
                      {selectedFile.description && (
                        <span className="text-xs text-slate-400 ml-3">{selectedFile.description}</span>
                      )}
                    </div>
                    <button
                      onClick={handleCopy}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="p-4 overflow-x-auto max-h-[540px] bg-[#070a13] font-mono text-xs leading-6">
                    {selectedFile.content.split('\n').map((line, idx) => (
                      <div key={idx} className="flex">
                        <span className="w-10 shrink-0 select-none text-slate-600 text-right pr-4">
                          {idx + 1}
                        </span>
                        <span className="text-slate-200 whitespace-pre">{line || ' '}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {explanation && (
                <div className="glass-card rounded-2xl p-4 text-xs text-slate-300 whitespace-pre-wrap border border-cyan-500/30">
                  <div className="font-semibold text-cyan-300 mb-1">AI File Explanation</div>
                  {explanation}
                </div>
              )}

              {reviewSummary && (
                <div className="glass-card rounded-2xl p-4 text-xs text-slate-300 whitespace-pre-wrap border border-amber-500/30">
                  <div className="font-semibold text-amber-300 mb-1">AI Code & Security Review</div>
                  {reviewSummary}
                </div>
              )}
            </section>
          </div>
        )}
      </motion.div>
    </AppLayout>
  );
}
