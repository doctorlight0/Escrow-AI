interface StellarLoaderProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

/** Branded orbital loading indicator (CSS-only, respects reduced motion). */
export function StellarLoader({ label = 'Loading', compact = false, className = '' }: StellarLoaderProps) {
  const size = compact ? 'w-7 h-7' : 'w-12 h-12';
  return (
    <div className={`flex items-center justify-center gap-3 ${className}`} role="status" aria-live="polite">
      <span className={`relative ${size} inline-flex items-center justify-center`} aria-hidden="true">
        <span className="absolute inset-0 rounded-full border border-indigo-500/30" />
        <span className="absolute inset-0 rounded-full border-t-2 border-cyan-400 stellar-spin" />
        <span className="absolute inset-[22%] rounded-full border border-violet-400/60 border-b-transparent stellar-spin-reverse" />
        <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]" />
      </span>
      {!compact && <span className="text-xs text-slate-400">{label}</span>}
      {compact && <span className="sr-only">{label}</span>}
    </div>
  );
}
