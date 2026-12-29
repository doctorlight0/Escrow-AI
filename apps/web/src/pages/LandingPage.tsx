import React, { Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Blocks,
  CheckCircle2,
  Code2,
  Cpu,
  FileCode2,
  GitBranch,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wallet,
  Workflow,
} from 'lucide-react';
import { StellarFallbackVisual } from '../components/StellarFallbackVisual';
import { TiltCard } from '../components/TiltCard';
import { cardItem, cardStagger, fadeUp } from '../animations/variants';

const StellarNetwork3D = lazy(() => import('../components/StellarNetwork3D'));

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-obsidian text-slate-100 overflow-x-hidden">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-obsidian/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Cpu className="w-4 h-4 text-white" />
            </span>
            <span className="text-lg text-white">EscrowAI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#soroban" className="hover:text-white transition-colors">Soroban Builder</a>
            <a href="#plugins" className="hover:text-white transition-colors">Plugin Builder</a>
            <a href="#workflow" className="hover:text-white transition-colors">How It Works</a>
            <a href="#security" className="hover:text-white transition-colors">Verification</a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/auth"
              className="text-sm text-slate-300 hover:text-white px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1.5"
            >
              <Wallet className="w-3.5 h-3.5" /> Connect Wallet
            </Link>
            <Link
              to="/dashboard"
              className="text-sm font-medium px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition-all"
            >
              Launch Workspace
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative pt-16 pb-20 sm:pt-24 sm:pb-28 bg-radial-glow">
        <div className="absolute inset-0 bg-grid-pattern bg-[size:48px_48px] opacity-30 pointer-events-none" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative grid lg:grid-cols-12 gap-12 items-center">
          <motion.div {...fadeUp} className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-xs font-medium text-indigo-300">
              <Blocks className="w-3.5 h-3.5 text-cyan-400" />
              Stellar-first · SEP-10 wallet identity · AI engineering workspace
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
              Build on Stellar.{' '}
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-cyan-300 bg-clip-text text-transparent">
                Turn ideas into working code.
              </span>
            </h1>

            <p className="text-lg text-slate-300 max-w-2xl leading-relaxed">
              An AI-powered development workspace for creating Soroban smart contracts and Stellar
              integrations, from structured requirements to code generation and verification.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:via-indigo-500 hover:to-violet-500 text-white font-medium shadow-xl shadow-indigo-500/25 transition-all"
              >
                <Wallet className="w-4 h-4" /> Connect Stellar Wallet <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 font-medium transition-colors"
              >
                Explore Features
              </a>
            </div>

            <div className="pt-4 flex flex-wrap gap-6 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Separate Rust & TypeScript Pipelines
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-cyan-400" /> Real Toolchain Verification
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-indigo-400" /> SEP-10 Verified Wallet Access · No Paid API Key Required
              </span>
            </div>
          </motion.div>

          <div className="lg:col-span-5 h-[360px] sm:h-[440px] lg:h-[480px] scene-frame rounded-3xl p-3 relative">
            <Suspense fallback={<StellarFallbackVisual variant="hero" />}>
              <StellarNetwork3D variant="hero" />
            </Suspense>
            <div className="absolute top-4 left-4 flex flex-col gap-2 pointer-events-none">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-200 bg-obsidian/60 border border-cyan-500/30 backdrop-blur px-2.5 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)]" />
                SEP-10 Verified Identity
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-indigo-200 bg-obsidian/60 border border-indigo-500/30 backdrop-blur px-2.5 py-1 rounded-full w-fit">
                Stellar Testnet · Soroban
              </span>
            </div>
            <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-[11px] text-slate-400 pointer-events-none">
              <span className="font-mono">SOROBAN · STELLAR SDK</span>
              <span className="text-indigo-300">Interactive 3D Network</span>
            </div>
          </div>
        </div>
      </section>

      {/* Product Introduction */}
      <section id="features" className="py-20 border-t border-white/10 bg-abyss/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl font-bold text-white mb-3">
              Not a chatbot. A structured Stellar engineering workspace.
            </h2>
            <p className="text-slate-400">
              General AI chat produces plausible snippets without checking Soroban rules or
              toolchain builds. EscrowAI enforces specification approval, isolated generation, and
              honest verification reporting.
            </p>
          </div>

          <motion.div
            variants={cardStagger}
            initial="initial"
            whileInView="animate"
            viewport={{ once: true }}
            className="grid md:grid-cols-3 gap-6"
          >
            {[
              {
                icon: Layers,
                title: 'Specification-First Pipeline',
                desc: 'Every project is validated with Zod schemas, clarification questions, and an explicit approval gate before code is generated.',
              },
              {
                icon: GitBranch,
                title: 'Isolated Build Pipelines',
                desc: 'Soroban smart contracts (Rust) and Stellar plugins (TypeScript) use completely separate templates, generators, and validators.',
              },
              {
                icon: ShieldCheck,
                title: 'Honest Verification Reports',
                desc: 'Executes real cargo fmt/check/test or tsc/vitest checks in isolated sandboxes and reports exact pass, fail, or unavailable status.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <motion.div key={item.title} variants={cardItem}>
                  <TiltCard className="glass-card rounded-2xl p-6 h-full">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5 text-indigo-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-white mb-2">{item.title}</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
                  </TiltCard>
                </motion.div>
              );
            })}
          </motion.div>
        </div>
      </section>

      {/* Soroban Contract Builder & Stellar Plugin Builder */}
      <section className="py-20 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-8">
          <div id="soroban" className="glass-card rounded-2xl p-8 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300 bg-blue-500/10 border border-blue-500/25 px-2.5 py-1 rounded-md">
              <FileCode2 className="w-3.5 h-3.5" /> Soroban Smart Contract Builder
            </div>
            <h3 className="text-2xl font-bold text-white">Rust & Soroban SDK Contracts</h3>
            <p className="text-slate-400 text-sm leading-relaxed">
              Generate bounded, deterministic Soroban contracts with Cargo manifests,
              `require_auth()` authorization guards, typed error enums, and `Env::default()` unit
              tests.
            </p>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400" /> Bounded patterns: Escrow, Token, RBAC, Simple & Milestone Payments
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400" /> Automated `cargo fmt`, `cargo check`, and `cargo test` verification
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400" /> Static security rule scanning for secrets, `unsafe`, and auth checks
              </li>
            </ul>
          </div>

          <div id="plugins" className="glass-card rounded-2xl p-8 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-1 rounded-md">
              <Code2 className="w-3.5 h-3.5" /> Stellar Plugin Builder
            </div>
            <h3 className="text-2xl font-bold text-white">TypeScript & Stellar SDK Plugins</h3>
            <p className="text-slate-400 text-sm leading-relaxed">
              Generate reusable, strictly typed TypeScript integrations for Horizon, Soroban RPC,
              account inspection, transaction preparation, and wallet connectors.
            </p>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400" /> Strict TypeScript with `@stellar/stellar-sdk` & StrKey validation
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400" /> Automated `tsc --noEmit` typechecking and Vitest test execution
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400" /> Configurable Testnet, Futurenet, and Local Quickstart endpoints
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* How EscrowAI Works */}
      <section id="workflow" className="py-20 border-t border-white/10 bg-abyss/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-bold text-white mb-3">How EscrowAI Works</h2>
            <p className="text-slate-400 text-sm">
              Every stage is tracked and recorded so generated artifacts trace back to approved
              requirements.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { step: '01', title: 'Idea', desc: 'Describe contract or plugin goal' },
              { step: '02', title: 'Clarify', desc: 'Resolve auth & asset questions' },
              { step: '03', title: 'Specify', desc: 'Edit & approve Zod spec' },
              { step: '04', title: 'Architect', desc: 'Review modules & storage' },
              { step: '05', title: 'Generate', desc: 'Produce Rust or TS files' },
              { step: '06', title: 'Verify', desc: 'Compile, test & inspect' },
            ].map((s) => (
              <div key={s.step} className="glass-card rounded-xl p-4 border border-white/10">
                <div className="text-xs font-mono text-indigo-400 mb-2">{s.step}</div>
                <div className="font-semibold text-white mb-1">{s.title}</div>
                <div className="text-xs text-slate-400">{s.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Verification & Security + Developer Workflow Demo */}
      <section id="security" className="py-20 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/25 px-3 py-1 rounded-full">
              <ShieldAlert className="w-3.5 h-3.5" /> Security & Verification Discipline
            </div>
            <h2 className="text-3xl font-bold text-white">
              Verified in sandboxes. Never deployed without human approval.
            </h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              EscrowAI treats AI output as untrusted by default. Compilation and tests run in
              isolated temporary workspaces with zero access to private keys or mainnet funds.
              Passing automated checks reduces risk — it never replaces a formal security audit.
            </p>
            <div className="flex gap-3 pt-2">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-obsidian font-semibold text-sm hover:bg-slate-200 transition-colors"
              >
                Open Developer Workspace <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 glass-card rounded-2xl p-5 font-mono text-xs space-y-3">
            <div className="flex items-center justify-between text-slate-400 border-b border-white/10 pb-3">
              <span className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" /> Verification Report Preview
              </span>
              <span className="text-emerald-400">ISOLATED SANDBOX</span>
            </div>
            <div className="space-y-2 text-slate-300">
              <div className="flex justify-between">
                <span>1. File & Structure Validation</span>
                <span className="text-emerald-400">PASSED</span>
              </div>
              <div className="flex justify-between">
                <span>2. Static Security Rule Checks</span>
                <span className="text-emerald-400">PASSED</span>
              </div>
              <div className="flex justify-between">
                <span>3. TypeScript / Soroban Compilation</span>
                <span className="text-cyan-300">REAL TOOLCHAIN</span>
              </div>
              <div className="flex justify-between">
                <span>4. Automated Unit Tests</span>
                <span className="text-cyan-300">VITEST / CARGO TEST</span>
              </div>
            </div>
            <div className="pt-2 border-t border-white/10 text-[11px] text-amber-300/90">
              Disclaimer: Automated checks do not constitute a comprehensive security audit.
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 border-t border-white/10 bg-gradient-to-b from-abyss to-obsidian">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
          <Workflow className="w-10 h-10 text-indigo-400 mx-auto" />
          <h2 className="text-3xl sm:text-4xl font-bold text-white">
            Ready to build your next Soroban contract or Stellar plugin?
          </h2>
          <p className="text-slate-400 max-w-xl mx-auto">
            Connect your Stellar wallet, approve a SEP-10 challenge, and launch the EscrowAI
            workspace — no paid AI API key or database setup required.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              to="/auth"
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-medium shadow-lg shadow-indigo-500/25 inline-flex items-center gap-2"
            >
              <Wallet className="w-4 h-4" /> Connect Wallet
            </Link>
            <Link
              to="/dashboard"
              className="px-6 py-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 font-medium"
            >
              Open Dashboard
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>EscrowAI MVP — Stellar & Soroban AI Developer Platform</span>
          <span>Target Networks: Testnet · Futurenet · Local Quickstart</span>
        </div>
      </footer>
    </div>
  );
}
