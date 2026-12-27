import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Play, CheckCircle2, FileSearch, Scale, ListChecks, RefreshCw, FileCheck2 } from 'lucide-react';
import Navbar from '../components/Navbar';

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Requirement Extraction',
    desc: 'Extracts structured compliance controls from PDF, DOCX, or TXT checklist documents with clear references.',
    icon: FileSearch,
    tone: 'bg-brand-50 text-brand-700 border-brand-200/80',
  },
  {
    num: '02',
    title: 'Document Analysis',
    desc: 'Identifies key facts, effective dates, entity identifiers, and verifiable evidence statements across all uploads.',
    icon: FileCheck2,
    tone: 'bg-sky-50 text-sky-700 border-sky-200/80',
  },
  {
    num: '03',
    title: 'Evidence Mapping',
    desc: 'Links each documentary excerpt directly to requirements to establish auditable satisfaction status.',
    icon: CheckCircle2,
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  },
  {
    num: '04',
    title: 'Gap & Conflict Detection',
    desc: 'Surfaces missing evidence, expiring certificates, and cross-document factual discrepancies side by side.',
    icon: Scale,
    tone: 'bg-amber-50 text-amber-700 border-amber-200/80',
  },
  {
    num: '05',
    title: 'Prioritized Remediation',
    desc: 'Generates an actionable remediation plan detailing exact tasks, owners, due dates, and missing documents.',
    icon: ListChecks,
    tone: 'bg-violet-50 text-violet-700 border-violet-200/80',
  },
  {
    num: '06',
    title: 'Re-Verification & Audit Pack',
    desc: 'Re-evaluates updated evidence into immutable snapshots with score deltas and PDF/JSON audit exports.',
    icon: RefreshCw,
    tone: 'bg-teal-50 text-teal-700 border-teal-200/80',
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen cf-backdrop text-slate-900 flex flex-col">
      <Navbar />

      {/* Hero Section */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-brand-200/80 text-brand-700 text-xs font-medium shadow-sm mb-8 animate-fade-in">
          <ShieldCheck className="w-3.5 h-3.5 text-brand-600" />
          <span>Enterprise Compliance Verification</span>
          <span className="text-slate-300">•</span>
          <span className="text-slate-600">Evidence-Grounded AI</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-display font-extrabold tracking-tight max-w-4xl text-slate-900 leading-[1.1]">
          From requirements to ready-to-submit.{' '}
          <span className="text-brand-600">Autonomously.</span>
        </h1>

        <p className="mt-6 text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
          ComplyFlow analyzes compliance checklists and supporting evidence, flags gaps and cross-document conflicts, builds prioritized remediation plans, and delivers immutable audit-ready verification packages.
        </p>

        {/* CTA Buttons */}
        <div className="mt-10 flex flex-col sm:flex-row items-center gap-3.5">
          <Link
            to="/projects/new"
            className="w-full sm:w-auto px-7 py-3.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/20 transition-all flex items-center justify-center space-x-2"
          >
            <span>Start Compliance Check</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            to="/dashboard"
            className="w-full sm:w-auto px-7 py-3.5 rounded-xl text-sm font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm transition-all flex items-center justify-center space-x-2"
          >
            <Play className="w-4 h-4 text-brand-600" />
            <span>Open Workspace</span>
          </Link>
        </div>

        {/* Trust strip */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Source-traced citations
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Immutable snapshots
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Role-based approvals
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Local-first & self-hosted
          </span>
        </div>

        {/* 6-Step Workflow Section */}
        <div className="mt-20 w-full">
          <div className="max-w-xl mx-auto mb-10">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-brand-600 mb-2">
              How It Works
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900">
              End-to-End Verification Workflow
            </h2>
            <p className="text-sm text-slate-500 mt-2">
              Goal → Plan → Analyze → Act → Verify → Result
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-left">
            {WORKFLOW_STEPS.map(({ num, title, desc, icon: Icon, tone }) => (
              <div
                key={num}
                className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-card hover:shadow-card-hover hover:border-brand-200 transition-all"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${tone}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-400">{num}</span>
                </div>
                <h3 className="text-base font-display font-semibold text-slate-900 mb-1.5">{title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white/70 py-6 text-center text-xs text-slate-500">
        ComplyFlow • Autonomous Compliance Verification Platform • Google ADK + Gemini + FastAPI + SQLite
      </footer>
    </div>
  );
}
