export function StellarFallbackVisual() {
  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <svg
        viewBox="0 0 320 320"
        className="w-64 h-64 sm:w-72 sm:h-72 text-indigo-400/80"
        aria-label="Stellar network geometric fallback"
      >
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#06080f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="160" r="140" fill="url(#coreGlow)" />
        <ellipse
          cx="160"
          cy="160"
          rx="120"
          ry="48"
          transform="rotate(-24 160 160)"
          fill="none"
          stroke="#22d3ee"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <ellipse
          cx="160"
          cy="160"
          rx="120"
          ry="48"
          transform="rotate(28 160 160)"
          fill="none"
          stroke="#818cf8"
          strokeOpacity="0.35"
          strokeWidth="1.2"
        />
        <polygon
          points="160,72 228,120 202,204 118,204 92,120"
          fill="rgba(79,70,229,0.16)"
          stroke="#818cf8"
          strokeWidth="1.5"
        />
        <circle cx="160" cy="72" r="5" fill="#22d3ee" />
        <circle cx="228" cy="120" r="4" fill="#818cf8" />
        <circle cx="202" cy="204" r="4" fill="#22d3ee" />
        <circle cx="118" cy="204" r="4" fill="#818cf8" />
        <circle cx="92" cy="120" r="4" fill="#22d3ee" />
      </svg>
    </div>
  );
}
