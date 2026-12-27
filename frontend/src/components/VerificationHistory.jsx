import React, { useState, useEffect } from 'react';
import { 
  History, ArrowRight, CheckCircle2, AlertTriangle, XCircle, 
  Sparkles, Layers, ShieldCheck, ChevronRight, RefreshCw, Award,
  Download, FileText, FileCode, Loader2, AlertCircle, Check
} from 'lucide-react';
import api from '../api/client';

export default function VerificationHistory({ projectId, onSelectRun }) {
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [delta, setDelta] = useState(null);
  const [loading, setLoading] = useState(true);

  // Export states
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportSuccess, setExportSuccess] = useState('');
  const [exportError, setExportError] = useState('');

  const loadRuns = async () => {
    try {
      const runsData = await api.getVerificationRuns(projectId);
      setRuns(runsData || []);
      if (runsData && runsData.length > 0) {
        const latest = runsData[runsData.length - 1];
        setSelectedRunId(latest.run_id);
        if (runsData.length >= 2) {
          const deltaData = await api.getVerificationDelta(
            projectId, 
            runsData[0].run_id, 
            runsData[runsData.length - 1].run_id
          );
          setDelta(deltaData);
        }
      }
    } catch (err) {
      console.error('Failed to load verification runs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRuns();
  }, [projectId]);

  const handleExportPdf = async (runId) => {
    setExportingPdf(true);
    setExportError('');
    setExportSuccess('');
    try {
      await api.downloadReportPdf(projectId, runId);
      setExportSuccess(`PDF compliance report for ${runId.toUpperCase()} downloaded successfully.`);
      setTimeout(() => setExportSuccess(''), 4000);
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to generate PDF report.';
      setExportError(msg);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportJson = async (runId) => {
    setExportingJson(true);
    setExportError('');
    setExportSuccess('');
    try {
      await api.downloadReportJson(projectId, runId);
      setExportSuccess(`JSON audit export for ${runId.toUpperCase()} downloaded successfully.`);
      setTimeout(() => setExportSuccess(''), 4000);
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to generate JSON audit export.';
      setExportError(msg);
    } finally {
      setExportingJson(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 font-mono text-xs animate-pulse bg-canvas-card border border-canvas-border rounded-2xl shadow-card">
        Loading verification history...
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <div className="p-10 text-center bg-canvas-card border border-canvas-border rounded-2xl shadow-card">
        <History className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <h4 className="text-sm font-bold text-slate-900">No Verification Runs Yet</h4>
        <p className="text-xs text-slate-500 mt-1">
          Historical snapshots will be recorded every time an analysis or verification is run.
        </p>
      </div>
    );
  }

  const selectedRun = runs.find(r => r.run_id === selectedRunId) || runs[runs.length - 1];

  return (
    <div className="space-y-6">
      {/* 1. BEFORE → AFTER COMPARATIVE DELTA CARD (When 2+ runs exist) */}
      {delta && (
        <div className="p-6 bg-canvas-card border border-brand-300/70 rounded-2xl shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-brand-600" />
              <h3 className="text-sm font-display font-bold text-slate-900">
                Before → After Verification Progress
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              +{delta.score_diff}% Improvement
            </span>
          </div>

          {/* Visual Progression Banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center bg-slate-50 p-4 rounded-xl border border-slate-200">
            {/* Before */}
            <div className="text-center md:text-left space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block">
                Run {delta.from_run_number} (Initial)
              </span>
              <div className="text-2xl font-black font-mono text-amber-700">
                {delta.score_before}%
              </div>
              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                {delta.status_before}
              </span>
            </div>

            {/* Arrow & Metrics */}
            <div className="flex flex-col items-center justify-center space-y-1.5">
              <div className="flex items-center space-x-2 text-brand-700 font-mono text-xs font-semibold">
                <span>Resolved {delta.resolved_count} Gap(s)</span>
                <ArrowRight className="w-4 h-4" />
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div 
                  className="bg-brand-600 h-full transition-all duration-500 rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, delta.score_after))}%` }}
                />
              </div>
            </div>

            {/* After */}
            <div className="text-center md:text-right space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block">
                Run {delta.to_run_number} (Verified)
              </span>
              <div className="text-2xl font-black font-mono text-emerald-700">
                {delta.score_after}%
              </div>
              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {delta.status_after}
              </span>
            </div>
          </div>

          {/* Requirement-Level Transitions */}
          <div className="space-y-2 pt-2">
            <span className="text-[11px] font-mono text-slate-500 uppercase font-bold tracking-wider block">
              Requirement Status Transitions:
            </span>
            <div className="grid grid-cols-1 gap-2">
              {delta.resolved_requirements?.map(req => (
                <div 
                  key={req.requirement_id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs"
                >
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-mono font-bold text-emerald-800">{req.requirement_id}</span>
                    <span className="text-slate-900 font-medium">{req.title}</span>
                  </div>
                  <div className="flex items-center space-x-2 font-mono text-[11px]">
                    <span className="text-amber-700">{req.status_before}</span>
                    <ArrowRight className="w-3 h-3 text-slate-400" />
                    <span className="text-emerald-700 font-bold">{req.status_after}</span>
                  </div>
                </div>
              ))}

              {delta.unchanged_requirements?.map(req => (
                <div 
                  key={req.requirement_id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600"
                >
                  <div className="flex items-center space-x-2">
                    <span className="font-mono font-semibold text-slate-500">{req.requirement_id}</span>
                    <span className="text-slate-700">{req.title}</span>
                  </div>
                  <div className="flex items-center space-x-2 font-mono text-[11px]">
                    <span>{req.status_before}</span>
                    <span className="text-slate-400">→</span>
                    <span className="text-slate-800 font-medium">{req.status_after}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. IMMUTABLE RUNS TIMELINE & REPORT EXPORT CONTROLS */}
      <div className="bg-canvas-card border border-canvas-border rounded-2xl p-6 shadow-card space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center space-x-2">
              <History className="w-4 h-4 text-brand-600" />
              <h3 className="text-base font-display font-bold text-slate-900">Verification Snapshots & Audit Reports</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any immutable point-in-time run to inspect findings or export enterprise compliance reports.
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold self-start sm:self-auto">
            {runs.length} Recorded Snapshot(s)
          </span>
        </div>

        {/* Snapshots Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {runs.map(run => {
            const isSelected = run.run_id === selectedRunId;
            const isReady = run.overall_status === 'READY';

            return (
              <button
                key={run.run_id}
                onClick={() => {
                  setSelectedRunId(run.run_id);
                  setExportError('');
                  setExportSuccess('');
                }}
                className={`p-4 rounded-xl text-left border transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-brand-50/60 border-brand-500 shadow-sm ring-1 ring-brand-500/20' 
                    : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2 gap-2">
                  <div className="flex items-center space-x-2">
                    <span className={`px-2 py-0.5 rounded-md font-mono text-xs font-bold ${
                      isSelected ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-800'
                    }`}>
                      Run {run.run_number}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {run.trigger === 'INITIAL_ANALYSIS' ? 'Initial Analysis' : 'Remediation Verified'}
                    </span>
                  </div>
                  <span className={`text-xs font-mono font-bold ${isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {run.compliance_score}% ({run.overall_status})
                  </span>
                </div>

                <p className="text-xs text-slate-700 line-clamp-2 mb-3">
                  {run.summary}
                </p>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-2 border-t border-slate-200/80">
                  <span>Satisfied: {run.satisfied_count}/{run.total_count}</span>
                  <span>{new Date(run.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Executive Summary (if present) */}
        {selectedRun?.executive_summary && (
          <div className="p-5 bg-slate-50 border border-brand-200 rounded-xl space-y-4">
            <div className="flex items-center space-x-2 pb-3 border-b border-slate-200">
              <Sparkles className="w-4 h-4 text-brand-600" />
              <h4 className="text-sm font-display font-bold text-slate-900">Executive Summary</h4>
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                AI-Generated
              </span>
            </div>

            {/* Overall Assessment */}
            <div className="p-3.5 rounded-lg bg-white border border-slate-200">
              <p className="text-xs text-slate-700 leading-relaxed">
                {selectedRun.executive_summary.overall_assessment}
              </p>
            </div>

            {/* Strengths */}
            {selectedRun.executive_summary.strengths?.length > 0 && (
              <div>
                <span className="text-[10px] font-mono text-emerald-700 uppercase font-bold tracking-wider block mb-2">
                  Strengths
                </span>
                <div className="space-y-1.5">
                  {selectedRun.executive_summary.strengths.map((s, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                      <span>{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Key Risks */}
            {selectedRun.executive_summary.key_risks?.length > 0 && (
              <div>
                <span className="text-[10px] font-mono text-red-700 uppercase font-bold tracking-wider block mb-2">
                  Key Risks
                </span>
                <div className="space-y-1.5">
                  {selectedRun.executive_summary.key_risks.map((r, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-700">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
                      <span>{r}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Priority Actions */}
            {selectedRun.executive_summary.priority_actions?.length > 0 && (
              <div>
                <span className="text-[10px] font-mono text-amber-800 uppercase font-bold tracking-wider block mb-2">
                  Priority Actions
                </span>
                <div className="space-y-1.5">
                  {selectedRun.executive_summary.priority_actions.map((a, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-700">
                      <ArrowRight className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                      <span>{a}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Notable Findings */}
            {selectedRun.executive_summary.notable_findings?.length > 0 && (
              <div>
                <span className="text-[10px] font-mono text-slate-500 uppercase font-bold tracking-wider block mb-2">
                  Notable Findings
                </span>
                <div className="space-y-1">
                  {selectedRun.executive_summary.notable_findings.map((f, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-slate-600">
                      <span className="text-slate-400 mt-0.5">•</span>
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Selected Snapshot Export & Audit Action Panel */}
        {selectedRun && (
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Export Audit Report for <span className="font-mono text-brand-700">Run {selectedRun.run_number} ({selectedRun.run_id})</span>
                  </h4>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Point-in-Time Snapshot from {new Date(selectedRun.timestamp).toLocaleString()} • Score: {selectedRun.compliance_score}%
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  onClick={() => handleExportPdf(selectedRun.run_id)}
                  disabled={exportingPdf || exportingJson}
                  className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg text-xs font-bold bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white shadow-sm transition-all cursor-pointer"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{exportingPdf ? 'Generating PDF...' : 'Download Audit PDF'}</span>
                </button>

                <button
                  onClick={() => handleExportJson(selectedRun.run_id)}
                  disabled={exportingPdf || exportingJson}
                  className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 shadow-sm transition-all cursor-pointer"
                  title="Export complete structured audit data in JSON format"
                >
                  {exportingJson ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCode className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span>{exportingJson ? 'Exporting...' : 'Export JSON'}</span>
                </button>
              </div>
            </div>

            {/* Inline Notifications / Errors */}
            {exportError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center space-x-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{exportError}</span>
              </div>
            )}

            {exportSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center space-x-2 text-xs text-emerald-800">
                <Check className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{exportSuccess}</span>
              </div>
            )}

            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
              <span>• Complete evidence quotes included</span>
              <span>• Source contradiction side-by-side comparison</span>
              <span>• Human auditor governance log distinguished</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
