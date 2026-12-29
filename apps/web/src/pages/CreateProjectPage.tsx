import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, Code2, FileCode2 } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import type { ProjectType, StellarNetwork } from '../types';
import { fadeUp } from '../animations/variants';

export default function CreateProjectPage() {
  const [searchParams] = useSearchParams();
  const initialType =
    searchParams.get('type') === 'stellar_plugin' ? 'stellar_plugin' : 'soroban_contract';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [type, setType] = useState<ProjectType>(initialType);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mainObjective, setMainObjective] = useState('');
  const [targetNetwork, setTargetNetwork] = useState<StellarNetwork>('testnet');
  const [functionalityText, setFunctionalityText] = useState('');
  const [techReqText, setTechReqText] = useState('');
  const [constraintsText, setConstraintsText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const { notify } = useToast();

  const splitLines = (text: string) =>
    text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const derivedName = name.trim() || description.trim().split(/\s+/).slice(0, 5).join(' ') || 'Untitled Project';
    const derivedObjective = mainObjective.trim() || description.trim().slice(0, 200);
    let funcs = splitLines(functionalityText);
    if (funcs.length === 0) {
      funcs = type === 'soroban_contract'
        ? ['Initialize contract state', 'Execute primary operation', 'Query current state']
        : ['Validate Stellar addresses', 'Query Horizon', 'Return typed results'];
    }
    if (derivedObjective.length < 5) {
      notify('Please describe your project in a bit more detail.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createProject({
        name: derivedName,
        type,
        description: description.trim(),
        mainObjective: derivedObjective,
        desiredFunctionality: funcs,
        technicalRequirements: splitLines(techReqText),
        constraints: splitLines(constraintsText),
        targetNetwork,
      });
      notify('Project created! Opening AI Workspace.', 'success');
      navigate(`/projects/${res.project.id}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create project', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <motion.div {...fadeUp} className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Create New Project</h1>
          <p className="text-sm text-slate-400 mt-1">
            Step {step} of 3 — Guided requirement capture for Stellar development.
          </p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: 1, label: '1. Target Type' },
            { n: 2, label: '2. Overview' },
            { n: 3, label: '3. Requirements' },
          ].map((s) => (
            <div
              key={s.n}
              className={`px-3 py-2 rounded-xl text-xs font-medium border ${
                step === s.n
                  ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-200'
                  : step > s.n
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-surface/50 border-white/10 text-slate-400'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="glass-card rounded-2xl p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">Choose what you are building</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setType('soroban_contract')}
                  className={`text-left p-5 rounded-2xl border transition-all ${
                    type === 'soroban_contract'
                      ? 'bg-blue-500/15 border-blue-500 text-white'
                      : 'bg-abyss/60 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <FileCode2 className="w-6 h-6 text-blue-400 mb-3" />
                  <div className="font-semibold mb-1">Soroban Smart Contract</div>
                  <p className="text-xs text-slate-400">
                    Rust + soroban-sdk contract with storage, auth guards, and Cargo tests.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setType('stellar_plugin')}
                  className={`text-left p-5 rounded-2xl border transition-all ${
                    type === 'stellar_plugin'
                      ? 'bg-cyan-500/15 border-cyan-500 text-white'
                      : 'bg-abyss/60 border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <Code2 className="w-6 h-6 text-cyan-400 mb-3" />
                  <div className="font-semibold mb-1">Stellar Plugin / Integration</div>
                  <p className="text-xs text-slate-400">
                    TypeScript + @stellar/stellar-sdk package with Vitest unit tests.
                  </p>
                </button>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
                >
                  Continue <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">Project Overview</h2>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Project Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    type === 'soroban_contract'
                      ? 'e.g. Freelance Milestone Escrow'
                      : 'e.g. Stellar Payment Watcher'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Main Objective *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={mainObjective}
                  onChange={(e) => setMainObjective(e.target.value)}
                  placeholder="One-sentence summary of the core goal"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Detailed Description *
                </label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe actors, state transitions, or Stellar SDK operations..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Target Network
                </label>
                <select
                  value={targetNetwork}
                  onChange={(e) => setTargetNetwork(e.target.value as StellarNetwork)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="testnet">Stellar Testnet</option>
                  <option value="futurenet">Stellar Futurenet</option>
                  <option value="local">Local Quickstart</option>
                </select>
              </div>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (description.trim().length < 10) {
                      notify('Please describe your project (at least 10 characters).', 'error');
                      return;
                    }
                    setStep(3);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
                >
                  Continue <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-white">Functional & Technical Requirements</h2>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Desired Functionality (one per line) *
                </label>
                <textarea
                  required
                  rows={4}
                  value={functionalityText}
                  onChange={(e) => setFunctionalityText(e.target.value)}
                  placeholder={
                    type === 'soroban_contract'
                      ? 'Initialize escrow with buyer, seller, arbiter\nRelease funds on arbiter approval\nRefund buyer on dispute'
                      : 'Validate Stellar G... public keys\nFetch account balances from Horizon\nQuery latest Soroban ledger'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Technical Requirements (optional, one per line)
                </label>
                <textarea
                  rows={2}
                  value={techReqText}
                  onChange={(e) => setTechReqText(e.target.value)}
                  placeholder="Deterministic execution, strict unit test coverage"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Constraints (optional, one per line)
                </label>
                <textarea
                  rows={2}
                  value={constraintsText}
                  onChange={(e) => setConstraintsText(e.target.value)}
                  placeholder="Testnet only; no mainnet deployment"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-abyss border border-white/10 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-medium disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Creating...' : 'Create Project & Open Workspace'}
                </button>
              </div>
            </div>
          )}
        </form>
      </motion.div>
    </AppLayout>
  );
}
