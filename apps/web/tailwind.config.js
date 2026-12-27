/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#06080f',
        abyss: '#0a0e1a',
        surface: '#111629',
        panel: '#151b33',
        borderSubtle: 'rgba(148, 163, 184, 0.12)',
        electric: '#3b82f6',
        indigoGlow: '#6366f1',
        violetGlow: '#8b5cf6',
        cyanAccent: '#22d3ee',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'monospace'],
      },
      backgroundImage: {
        'radial-glow': 'radial-gradient(circle at 50% 0%, rgba(99, 102, 241, 0.16), transparent 60%)',
        'grid-pattern': 'linear-gradient(to right, rgba(148,163,184,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.05) 1px, transparent 1px)',
      },
    },
  },
  plugins: [],
};
