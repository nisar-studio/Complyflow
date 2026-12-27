import React from 'react';
import { AlertCircle, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

export default function ComplianceScore({
  score,
  overallStatus,
  satisfiedCount,
  totalCount,
  missingCount,
  conflictCount,
  aiScore = null,
  adjustedScore = null,
  hasOverrides = false,
}) {
  const displayScore = hasOverrides && adjustedScore !== null ? adjustedScore : score;
  const isReady = overallStatus === 'READY' || displayScore === 100;

  return (
    <div className="bg-canvas-card border border-canvas-border rounded-2xl p-6 shadow-card">
      <div className="flex flex-col md:flex-row items-center justify-between gap-6">
        {/* Gauge / Score Badge */}
        <div className="flex items-center space-x-6">
          <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-100"
                strokeWidth="3.5"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className={isReady ? 'text-emerald-600' : 'text-amber-500'}
                strokeDasharray={`${displayScore || 0}, 100`}
                strokeWidth="3.5"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-display font-bold font-mono text-slate-900">
                {Math.round(displayScore || 0)}%
              </span>
              <span className="text-[10px] font-mono font-semibold uppercase text-slate-500">Score</span>
            </div>
          </div>

          <div>
            <h3 className="text-xl font-display font-bold text-slate-900">Compliance Status</h3>

            <div className="mt-2 flex items-center flex-wrap gap-2">
              {isReady ? (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                  READY TO SUBMIT
                </span>
              ) : (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
                  ACTION REQUIRED
                </span>
              )}

              {hasOverrides && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                  Auditor Overrides Active
                </span>
              )}
            </div>

            {hasOverrides && aiScore !== null && (
              <div className="flex items-center space-x-3 text-xs font-mono mt-2.5 text-slate-600">
                <span>AI Automated: <b className="text-slate-900">{Math.round(aiScore)}%</b></span>
                <span className="text-slate-300">·</span>
                <span>Auditor-Adjusted: <b className="text-emerald-700">{Math.round(displayScore)}%</b></span>
              </div>
            )}

            <p className="text-xs text-slate-500 mt-2">
              {satisfiedCount} of {totalCount} requirements fully satisfied with verified evidence.
            </p>
          </div>
        </div>

        {/* Breakdown Stats */}
        <div className="grid grid-cols-3 gap-3 w-full md:w-auto">
          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 text-center min-w-[104px]">
            <div className="flex items-center justify-center text-emerald-600 mb-1">
              <CheckCircle className="w-4 h-4" />
            </div>
            <span className="text-lg font-display font-bold font-mono text-slate-900">{satisfiedCount || 0}</span>
            <p className="text-[11px] font-medium text-emerald-800">Satisfied</p>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 text-center min-w-[104px]">
            <div className="flex items-center justify-center text-amber-600 mb-1">
              <AlertCircle className="w-4 h-4" />
            </div>
            <span className="text-lg font-display font-bold font-mono text-slate-900">{missingCount || 0}</span>
            <p className="text-[11px] font-medium text-amber-800">Missing</p>
          </div>

          <div className="p-3.5 rounded-xl bg-violet-50/60 border border-violet-200/80 text-center min-w-[104px]">
            <div className="flex items-center justify-center text-violet-600 mb-1">
              <XCircle className="w-4 h-4" />
            </div>
            <span className="text-lg font-display font-bold font-mono text-slate-900">{conflictCount || 0}</span>
            <p className="text-[11px] font-medium text-violet-800">Conflicts</p>
          </div>
        </div>
      </div>
    </div>
  );
}
