import type { VerificationStatus } from '../types';

export function StatusBadge({ status }: { status: VerificationStatus | string }) {
  const styles: Record<string, string> = {
    passed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    verified: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    generated: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    architecture_ready: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    spec_ready: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    clarifying: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    not_configured: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    not_executed: 'bg-slate-500/15 text-slate-400 border-slate-600/30',
    draft: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };

  const labels: Record<string, string> = {
    passed: 'Passed',
    failed: 'Failed',
    warning: 'Warning',
    not_configured: 'Not configured',
    not_executed: 'Not executed',
    verified: 'Verified',
    generated: 'Generated',
    architecture_ready: 'Architecture Ready',
    spec_ready: 'Spec Ready',
    clarifying: 'Clarifying',
    draft: 'Draft',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[status] || styles.draft
      }`}
    >
      {labels[status] || status}
    </span>
  );
}
