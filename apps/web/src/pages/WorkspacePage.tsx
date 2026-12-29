import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bot,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  FileText,
  Layers,
  MessageSquare,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { ClarificationQuestion, ProjectRecord } from '../types';
import { fadeUp } from '../animations/variants';
import { StellarLoader } from '../components/StellarLoader';
import { StellarFallbackVisual } from '../components/StellarFallbackVisual';

const StellarNetwork3D = lazy(() => import('../components/StellarNetwork3D'));

export default function WorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [chatInput, setChatInput] = useState('');
  const { notify } = useToast();

  const loadProject = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const res = await api.getProject(projectId);
      setProject(res.project);
      if (res.project.specification?.unresolvedQuestions) {
        setQuestions(res.project.specification.unresolvedQuestions);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load project', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProject();
  }, [projectId]);

  const handleClarify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!project) return;
    setBusyAction('clarifying');
    try {
      const res = await api.clarify(project.id, {
        answers,
        message: chatInput.trim() || undefined,
      });
      setChatInput('');
      setQuestions(res.questions as ClarificationQuestion[]);
      setProject(res.project);
      notify('Clarification updated', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Clarification failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateSpec = async () => {
    if (!project) return;
    setBusyAction('specification');
    try {
      const res = await api.generateSpecification(project.id, answers);
      setProject(res.project);
      setQuestions(res.specification.unresolvedQuestions);
      notify('Structured specification generated', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Spec generation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveSpec = async () => {
    if (!project?.specification) return;
    const pendingRequired = project.specification.unresolvedQuestions.filter(
      (q) => q.required && !(answers[q.id] || q.answer)
    );
    if (pendingRequired.length > 0) {
      notify(
        `Answer ${pendingRequired.length} required clarification question${pendingRequired.length === 1 ? '' : 's'} before approving the specification.`,
        'error'
      );
      return;
    }
    setBusyAction('approve');
    try {
      const updatedSpec = {
        ...project.specification,
        unresolvedQuestions: project.specification.unresolvedQuestions.map((q) => ({
          ...q,
          answer: answers[q.id] || q.answer,
          resolved: Boolean(answers[q.id] || q.answer || !q.required),
        })),
        approved: true,
        approvedAt: new Date().toISOString(),
      };
      const res = await api.updateSpecification(project.id, updatedSpec);
      setProject(res.project);
      notify('Specification approved', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateArchitecture = async () => {
    if (!project) return;
    setBusyAction('architecture');
    try {
      const res = await api.generateArchitecture(project.id);
      setProject(res.project);
      notify('Architecture plan generated', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Architecture generation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateCode = async () => {
    if (!project) return;
    setBusyAction('generate');
    try {
      const res =
        project.type === 'soroban_contract'
          ? await api.generateContract(project.id)
          : await api.generatePlugin(project.id);
      setProject(res.project);
      notify('Code generated! Ready for verification.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Code generation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunVerification = async () => {
    if (!project) return;
    setBusyAction('verify');
    try {
      const res = await api.runVerification(project.id);
      setProject(res.project);
      notify(res.project.verification?.summary || 'Verification finished', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportBundle = () => {
    if (!project) return;
    const bundle = {
      exportedAt: new Date().toISOString(),
      project: {
        id: project.id,
        name: project.name,
        type: project.type,
        targetNetwork: project.targetNetwork,
        pattern: project.pattern,
      },
      specification: project.specification,
      architecture: project.architecture,
      files: project.files,
      verification: project.verification,
      notice: 'Exported from EscrowAI. Human review required before deployment.',
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-escrowai.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('Exported project bundle with verification report', 'success');
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="max-w-7xl mx-auto px-4 py-10 space-y-4">
          <div className="h-12 rounded-xl bg-surface/60 animate-pulse" />
          <div className="glass-card rounded-2xl p-12">
            <StellarLoader label="Loading project workspace…" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (!project) {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-xl font-semibold text-white">Project not found</h1>
          <Link to="/dashboard" className="text-indigo-400 hover:underline text-sm">
            Return to Dashboard
          </Link>
        </div>
      </AppLayout>
    );
  }

  const workflowSteps = [
    { label: '1. Requirements', done: true },
    { label: '2. Clarification', done: Boolean(project.specification) || questions.length > 0 },
    { label: '3. Specification', done: Boolean(project.specification?.approved) },
    { label: '4. Architecture', done: Boolean(project.architecture) },
    { label: '5. Code Generation', done: project.files.length > 0 },
    { label: '6. Verification', done: Boolean(project.verification) },
  ];
  const completedSteps = workflowSteps.filter((s) => s.done).length;
  const pipelineProgress = completedSteps / workflowSteps.length;
  const pendingRequiredQuestions =
    project.specification?.unresolvedQuestions.filter((q) => q.required && !(answers[q.id] || q.answer)) ?? [];

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-4">
        {/* Top Workspace Bar */}
        <div className="glass-panel rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              {project.type === 'soroban_contract' ? (
                <FileCode2 className="w-5 h-5 text-blue-400" />
              ) : (
                <Code2 className="w-5 h-5 text-cyan-400" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-semibold text-white">{project.name}</h1>
                <StatusBadge status={project.status} />
              </div>
              <p className="text-xs text-slate-400">
                {project.type === 'soroban_contract' ? 'Soroban Rust Contract' : 'Stellar TS Plugin'} · Pattern: {project.pattern} · Network: {project.targetNetwork}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/projects/${project.id}/spec`}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" /> Specification
            </Link>
            <Link
              to={`/projects/${project.id}/code`}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <Code2 className="w-3.5 h-3.5" /> Code ({project.files.length})
            </Link>
            <Link
              to={`/projects/${project.id}/verify`}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Verification
            </Link>
            <button
              onClick={handleExportBundle}
              className="px-3 py-1.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-500 text-xs text-white font-medium flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          </div>
        </div>

        {/* 3-Pane IDE Layout */}
        <div className="grid lg:grid-cols-12 gap-4 items-start">
          {/* LEFT SIDEBAR: Steps + Files */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="glass-card rounded-2xl overflow-hidden">
              <div className="relative h-40 scene-frame rounded-none border-0 border-b border-white/10">
                <div className="absolute inset-0">
                  <Suspense fallback={<StellarFallbackVisual variant="pipeline" progress={pipelineProgress} />}>
                    <StellarNetwork3D variant="pipeline" progress={pipelineProgress} />
                  </Suspense>
                </div>
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-[10px] font-mono text-slate-400 pointer-events-none">
                  <span>PIPELINE ORBIT</span>
                  <span className="text-cyan-300">{Math.round(pipelineProgress * 100)}%</span>
                </div>
              </div>
              <div className="p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Pipeline Stages
                </div>
                <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-500 transition-all duration-700"
                    style={{ width: `${Math.round(pipelineProgress * 100)}%` }}
                  />
                </div>
                <div className="space-y-1.5">
                  {workflowSteps.map((s) => (
                    <div
                      key={s.label}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                        s.done
                          ? 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/20'
                          : 'bg-abyss/60 text-slate-400 border border-white/5'
                      }`}
                    >
                      <span>{s.label}</span>
                      {s.done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <span className="w-2 h-2 rounded-full border border-slate-600" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Generated Files
                </span>
                <span className="text-xs text-slate-500">{project.files.length}</span>
              </div>
              {project.files.length === 0 ? (
                <p className="text-xs text-slate-500">No files generated yet.</p>
              ) : (
                <div className="space-y-1">
                  {project.files.map((f) => (
                    <Link
                      key={f.path}
                      to={`/projects/${project.id}/code?file=${encodeURIComponent(f.path)}`}
                      className="block px-2.5 py-1.5 rounded-lg text-xs font-mono text-slate-300 hover:bg-white/5 hover:text-white truncate"
                    >
                      {f.path}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </aside>

          {/* MAIN PANEL: AI Pipeline Actions & Conversation */}
          <section className="lg:col-span-6 space-y-4">
            {/* Pipeline Action Bar */}
            <div className="glass-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> AI Builder Controls
                </span>
                {busyAction && (
                  <span className="flex items-center gap-2 text-xs text-indigo-300">
                    <StellarLoader compact label={`Running ${busyAction}`} />
                    Running {busyAction}...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleClarify()}
                  disabled={Boolean(busyAction)}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 disabled:opacity-50"
                >
                  1. Clarify Requirements
                </button>
                <button
                  onClick={handleGenerateSpec}
                  disabled={Boolean(busyAction)}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 disabled:opacity-50"
                >
                  2. Generate Spec
                </button>
                <button
                  onClick={handleApproveSpec}
                  disabled={
                    Boolean(busyAction) ||
                    !project.specification ||
                    pendingRequiredQuestions.length > 0
                  }
                  title={
                    pendingRequiredQuestions.length > 0
                      ? 'Answer all required clarification questions first'
                      : undefined
                  }
                  className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-medium text-emerald-200 disabled:opacity-40"
                >
                  3. Approve Spec
                </button>
                <button
                  onClick={handleGenerateArchitecture}
                  disabled={Boolean(busyAction) || !project.specification}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 disabled:opacity-40"
                >
                  4. Design Architecture
                </button>
                <button
                  onClick={handleGenerateCode}
                  disabled={
                    Boolean(busyAction) ||
                    !project.specification?.approved ||
                    pendingRequiredQuestions.length > 0
                  }
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-xs font-medium text-white disabled:opacity-40 flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" /> 5. Generate Code
                </button>
                <button
                  onClick={handleRunVerification}
                  disabled={Boolean(busyAction) || project.files.length === 0}
                  className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-medium text-cyan-200 disabled:opacity-40 flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> 6. Verify
                </button>
              </div>
              {pendingRequiredQuestions.length > 0 && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  {pendingRequiredQuestions.length} required clarification question
                  {pendingRequiredQuestions.length === 1 ? '' : 's'} still need an answer before the
                  specification can be approved and code generated.
                </div>
              )}
            </div>

            {/* Clarification Questions */}
            {questions.length > 0 && (
              <div className="glass-card rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-semibold text-white">Clarification Questions</h2>
                <div className="space-y-3">
                  {questions.map((q) => (
                    <div key={q.id} className="p-3.5 rounded-xl bg-abyss/80 border border-white/10 space-y-2">
                      <div className="text-xs text-slate-200 font-medium">
                        {q.question}
                        {q.required && <span className="text-rose-400 ml-1">*</span>}
                      </div>
                      {q.options && q.options.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {q.options.map((opt) => {
                            const selected = (answers[q.id] || q.answer) === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={Boolean(busyAction)}
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                                  selected
                                    ? 'bg-indigo-600/30 border-indigo-400 text-white'
                                    : 'bg-surface border-white/10 text-slate-300 hover:border-white/25'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={answers[q.id] ?? q.answer ?? ''}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                          placeholder="Enter answer..."
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-white/10 text-xs text-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Architecture Summary */}
            {project.architecture && (
              <div className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-400" /> Proposed Architecture
                </h2>
                <p className="text-xs text-slate-300">{project.architecture.summary}</p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {project.architecture.modules.map((m) => (
                    <div key={m.path} className="p-3 rounded-xl bg-abyss/80 border border-white/10">
                      <div className="text-xs font-mono text-cyan-300">{m.path}</div>
                      <div className="text-xs font-medium text-white mt-0.5">{m.name}</div>
                      <div className="text-[11px] text-slate-400 mt-1">{m.responsibility}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Conversation Log */}
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-400" /> AI Engineering Thread
              </h2>
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {project.conversations.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3 rounded-xl text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-indigo-600/20 border border-indigo-500/30 text-indigo-100 ml-8'
                        : 'bg-abyss/80 border border-white/10 text-slate-300 mr-4'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                      <span className="flex items-center gap-1 uppercase font-semibold">
                        <Bot className="w-3 h-3" /> {msg.role}
                        {msg.isDemo && (
                          <span className="text-amber-300 bg-amber-500/15 px-1.5 py-0.2 rounded">
                            DEMO
                          </span>
                        )}
                      </span>
                      <span>{new Date(msg.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleClarify} className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a question or describe requirement refinements..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-abyss border border-white/10 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={Boolean(busyAction) || !chatInput.trim()}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-40 flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" /> Send
                </button>
              </form>
            </div>
          </section>

          {/* RIGHT PANEL: Context, Dependencies, Verification Status */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="glass-card rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Project Context
              </div>
              <p className="text-xs text-slate-300">{project.description}</p>
              <div className="pt-2 border-t border-white/10 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Spec Approved</span>
                  <span className={project.specification?.approved ? 'text-emerald-400' : 'text-amber-300'}>
                    {project.specification?.approved ? 'Yes' : 'Pending'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Files Generated</span>
                  <span className="text-slate-200">{project.files.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Verification</span>
                  {project.verification ? (
                    <StatusBadge status={project.verification.overallStatus} />
                  ) : (
                    <span className="text-slate-500">Not executed</span>
                  )}
                </div>
              </div>
            </div>

            {project.specification && (
              <div className="glass-card rounded-2xl p-4 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Dependencies
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {project.specification.dependencies.map((d) => (
                    <span
                      key={d}
                      className="text-[11px] font-mono px-2 py-1 rounded bg-abyss border border-white/10 text-slate-300"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="glass-card rounded-2xl p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Deployment Gate
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                EscrowAI never deploys contracts or signs transactions automatically. Export
                verified artifacts for manual review.
              </p>
            </div>
          </aside>
        </div>
      </motion.div>
    </AppLayout>
  );
}
