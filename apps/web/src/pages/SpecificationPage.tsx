import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Save } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { StatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { ProjectRecord, ProjectSpecification } from '../types';
import { fadeUp } from '../animations/variants';
import { StellarLoader } from '../components/StellarLoader';

export default function SpecificationPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [spec, setSpec] = useState<ProjectSpecification | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    if (!projectId) return;
    api
      .getProject(projectId)
      .then((res) => {
        setProject(res.project);
        setSpec(res.project.specification);
      })
      .catch((err) => notify(err instanceof Error ? err.message : 'Load failed', 'error'))
      .finally(() => setLoading(false));
  }, [projectId]);

  const handleSave = async (approve: boolean) => {
    if (!project || !spec) return;
    if (approve) {
      const unresolved = spec.unresolvedQuestions.filter((q) => q.required && !q.resolved);
      if (unresolved.length > 0) {
        notify(
          `Answer ${unresolved.length} required clarification question${unresolved.length === 1 ? '' : 's'} in the workspace before approving.`,
          'error'
        );
        return;
      }
    }
    setSaving(true);
    try {
      const payload: ProjectSpecification = {
        ...spec,
        approved: approve ? true : spec.approved,
        approvedAt: approve ? new Date().toISOString() : spec.approvedAt,
      };
      const res = await api.updateSpecification(project.id, payload);
      setProject(res.project);
      setSpec(res.specification);
      notify(approve ? 'Specification saved & approved!' : 'Specification saved', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto px-4 py-10">
          <div className="glass-card rounded-2xl p-12">
            <StellarLoader label="Loading specification…" />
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
              <h1 className="text-2xl font-bold text-white">Project Specification</h1>
              {spec && <StatusBadge status={spec.approved ? 'passed' : 'clarifying'} />}
            </div>
          </div>

          {spec && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleSave(false)}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Draft'}
              </button>
              <button
                onClick={() => handleSave(true)}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Specification
              </button>
            </div>
          )}
        </div>

        {!spec ? (
          <div className="glass-card rounded-2xl p-8 text-center space-y-3">
            <p className="text-slate-300 font-medium">No specification generated yet.</p>
            <Link
              to={`/projects/${project.id}`}
              className="inline-block px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium"
            >
              Generate Specification in Workspace
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <div className="grid sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block mb-1">Project Type</span>
                  <span className="font-mono text-white">{spec.projectType}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-1">Pattern</span>
                  <span className="font-mono text-cyan-300">{spec.pattern}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-1">Target Network</span>
                  <span className="font-mono text-indigo-300">{spec.targetNetwork}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Overview Description
                </label>
                <textarea
                  rows={3}
                  value={spec.description}
                  onChange={(e) => setSpec({ ...spec, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {(
                [
                  { key: 'functionalRequirements', title: 'Functional Requirements' },
                  { key: 'nonFunctionalRequirements', title: 'Non-Functional Requirements' },
                  { key: 'permissions', title: 'Permissions & Authorization' },
                  { key: 'securityRequirements', title: 'Security Considerations' },
                  { key: 'constraints', title: 'Constraints' },
                  { key: 'assumptions', title: 'Assumptions' },
                ] as const
              ).map((section) => (
                <div key={section.key} className="glass-card rounded-2xl p-5 space-y-2.5">
                  <h2 className="text-sm font-semibold text-white">{section.title}</h2>
                  <textarea
                    rows={4}
                    value={spec[section.key].join('\n')}
                    onChange={(e) =>
                      setSpec({
                        ...spec,
                        [section.key]: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-abyss border border-white/10 text-xs text-slate-200 font-mono"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </AppLayout>
  );
}
