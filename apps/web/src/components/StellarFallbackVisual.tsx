import React from 'react';

export type StellarVisualVariant = 'hero' | 'banner' | 'pipeline' | 'auth';

interface Props {
  variant?: StellarVisualVariant;
  progress?: number;
  className?: string;
  reduced?: boolean;
}

/**
 * Premium static/animated SVG fallback used when WebGL is unavailable,
 * the user prefers reduced motion, or a 3D chunk is still loading.
 */
export function StellarFallbackVisual({
  variant = 'hero',
  progress,
  className = '',
  reduced = false,
}: Props) {
  const p = typeof progress === 'number' ? Math.max(0, Math.min(1, progress)) : undefined;
  const nodeCount = variant === 'banner' ? 6 : 10;
  const nodes = Array.from({ length: nodeCount }, (_, i) => {
    const angle = (i / nodeCount) * Math.PI * 2 - Math.PI / 2;
    const rx = i % 2 === 0 ? 126 : 108;
    const ry = i % 2 === 0 ? 48 : 74;
    return {
      x: 180 + Math.cos(angle) * rx,
      y: 180 + Math.sin(angle) * ry,
      accent: i % 3 === 0 ? '#22d3ee' : '#818cf8',
    };
  });

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}
      aria-label="Stellar network orbital visualization"
      role="img"
    >
      <div className="absolute inset-0 scene-aurora" aria-hidden="true" />
      <svg
        viewBox="0 0 360 360"
        className={`relative w-full h-full max-w-[420px] max-h-full text-indigo-400/80 ${
          reduced ? 'motion-frozen' : ''
        }`}
      >
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
            <stop offset="45%" stopColor="#3b82f6" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#06080f" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
          <linearGradient id="coreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
        </defs>

        <circle cx="180" cy="180" r="150" fill="url(#coreGlow)" />

        {/* Orbit rings */}
        <g className="orbit-ring orbit-ring-1" style={{ transformOrigin: '180px 180px' }}>
          <ellipse
            cx="180"
            cy="180"
            rx="132"
            ry="48"
            transform="rotate(-24 180 180)"
            fill="none"
            stroke="url(#ringGrad)"
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
        </g>
        <g className="orbit-ring orbit-ring-2" style={{ transformOrigin: '180px 180px' }}>
          <ellipse
            cx="180"
            cy="180"
            rx="142"
            ry="58"
            transform="rotate(28 180 180)"
            fill="none"
            stroke="#818cf8"
            strokeOpacity="0.38"
            strokeWidth="1.1"
          />
        </g>
        <g className="orbit-ring orbit-ring-3" style={{ transformOrigin: '180px 180px' }}>
          <ellipse
            cx="180"
            cy="180"
            rx="150"
            ry="36"
            transform="rotate(78 180 180)"
            fill="none"
            stroke="#22d3ee"
            strokeOpacity="0.22"
            strokeWidth="0.9"
          />
        </g>

        {/* Progress arc (pipeline variants) */}
        {p !== undefined && (
          <circle
            cx="180"
            cy="180"
            r="156"
            fill="none"
            stroke="#22d3ee"
            strokeOpacity="0.85"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 156}`}
            strokeDashoffset={`${2 * Math.PI * 156 * (1 - p)}`}
            transform="rotate(-90 180 180)"
            className="transition-all duration-700"
          />
        )}

        {/* Core polyhedron */}
        <g className={reduced ? '' : 'float-soft'}>
          <polygon
            points="180,92 240,132 224,214 136,214 120,132"
            fill="rgba(79,70,229,0.16)"
            stroke="url(#ringGrad)"
            strokeWidth="1.6"
          />
          <polygon
            points="180,118 214,140 204,186 156,186 146,140"
            fill="rgba(59,130,246,0.24)"
            stroke="#93c5fd"
            strokeWidth="1"
          />
          <polygon
            points="180,142 198,156 192,182 168,182 162,156"
            fill="url(#coreGrad)"
            fillOpacity="0.85"
          />
          <circle cx="180" cy="180" r="26" fill="#60a5fa" opacity="0.16" className="pulse-glow" />
        </g>

        {/* Orbital nodes */}
        <g className="orbit-ring orbit-ring-4" style={{ transformOrigin: '180px 180px' }}>
          {nodes.map((n, i) => (
            <g key={i}>
              <circle cx={n.x} cy={n.y} r={p !== undefined && i / nodes.length < p ? 4.4 : 3.4} fill={n.accent} />
              <circle cx={n.x} cy={n.y} r="8" fill={n.accent} opacity="0.14" />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
