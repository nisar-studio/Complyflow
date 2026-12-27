import React from 'react';
import {
  Bot, CheckCircle2, AlertTriangle, Loader2,
  FileSearch, CheckSquare, ShieldAlert, ListCheck, RefreshCw, Cpu
} from 'lucide-react';

const TOOL_ICONS = {
  extract_requirements: FileSearch,
  analyze_documents: Bot,
  match_evidence: CheckSquare,
  detect_gaps: ShieldAlert,
  create_remediation_plan: ListCheck,
  verify_compliance: RefreshCw,
};

const TOOL_NAMES = {
  extract_requirements: 'Requirements Extraction',
  analyze_documents: 'Document Analysis',
  match_evidence: 'Evidence Mapping',
  detect_gaps: 'Gap Analysis',
  create_remediation_plan: 'Remediation Planning',
  verify_compliance: 'Verification Reasoning',
};

export default function AgentActivity({ events, isLive, currentTool, agentStatus }) {
  return (
    <div className="bg-canvas-card border border-canvas-border rounded-2xl p-6 shadow-card">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-center space-x-3.5">
          <div className="relative">
            <div className="w-11 h-11 rounded-xl bg-brand-50 border border-brand-200/80 flex items-center justify-center">
              <Cpu className="w-5 h-5 text-brand-600" />
            </div>
            {agentStatus === 'running' && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-brand-600"></span>
              </span>
            )}
          </div>
          <div>
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <h2 className="text-base sm:text-lg font-display font-bold text-slate-900">ComplyFlow ADK Agent</h2>
              {isLive ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5 animate-pulse"></span>
                  Live SSE
                </span>
              ) : agentStatus === 'running' ? (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  Polling Sync
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              Framework: Google ADK 2.8.0 • Model: {import.meta.env.VITE_GEMINI_MODEL || 'Gemini 3.5+'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-mono font-bold border ${
            agentStatus === 'completed'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : agentStatus === 'running'
              ? 'bg-brand-50 text-brand-700 border-brand-200 animate-pulse'
              : agentStatus === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}>
            {agentStatus === 'running' && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
            {agentStatus === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />}
            {agentStatus === 'error' && <AlertTriangle className="w-3.5 h-3.5 mr-1.5 text-red-600" />}
            {agentStatus.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Live Active Tool Banner */}
      {currentTool && agentStatus === 'running' && (
        <div className="mt-4 p-3.5 bg-brand-50/70 border border-brand-200 rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <Loader2 className="w-4 h-4 text-brand-600 animate-spin shrink-0" />
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-brand-700 font-bold">
                Executing ADK Tool
              </span>
              <p className="text-sm font-semibold text-slate-900">
                {TOOL_NAMES[currentTool] || currentTool}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-brand-700 bg-white border border-brand-200/80 px-2 py-0.5 rounded-md shrink-0">
            tool: {currentTool}
          </span>
        </div>
      )}

      {/* Event Timeline Stream */}
      <div className="mt-5 space-y-2.5 max-h-[26rem] overflow-y-auto pr-1">
        {events.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-500 text-sm bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
            {agentStatus === 'running' ? (
              <>
                <Loader2 className="w-6 h-6 mx-auto mb-2.5 animate-spin text-brand-600" />
                <p className="font-medium text-slate-700">Initializing ADK Agent...</p>
                <p className="text-xs text-slate-500 mt-1">Preparing document context and compliance tools</p>
              </>
            ) : agentStatus === 'error' ? (
              <>
                <AlertTriangle className="w-6 h-6 mx-auto mb-2.5 text-red-600" />
                <p className="font-medium text-red-800">Agent execution failed before completing any step.</p>
                <p className="text-xs text-slate-600 mt-1">Check the error banner above and click Retry.</p>
              </>
            ) : (
              'No agent activity recorded yet.'
            )}
          </div>
        ) : (
          events.map((evt, idx) => {
            const Icon = (evt.tool && TOOL_ICONS[evt.tool]) || Bot;
            const isError = evt.status === 'error' || evt.type === 'AGENT_ERROR';
            const isCompleted = evt.status === 'completed' || evt.type.includes('COMPLETED');

            return (
              <div
                key={evt.event_id || idx}
                className={`p-3.5 rounded-xl border transition-all animate-fade-in ${
                  isError
                    ? 'bg-red-50/80 border-red-200 text-red-900'
                    : isCompleted
                    ? 'bg-slate-50/70 border-slate-200/80 text-slate-900'
                    : 'bg-brand-50/60 border-brand-200/80 text-brand-950'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div className={`p-1.5 rounded-lg mt-0.5 shrink-0 ${
                      isError
                        ? 'bg-red-100 text-red-600'
                        : isCompleted
                        ? 'bg-emerald-100 text-emerald-600'
                        : 'bg-brand-100 text-brand-700'
                    }`}>
                      {isError ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : isCompleted ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Icon className="w-4 h-4 animate-spin" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-500">
                          {evt.tool ? TOOL_NAMES[evt.tool] || evt.tool : evt.type}
                        </span>
                        {evt.tool && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            {evt.tool}
                          </span>
                        )}
                      </div>
                      <p className={`text-sm font-medium mt-0.5 ${isError ? 'text-red-800' : 'text-slate-900'}`}>
                        {evt.summary}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {evt.timestamp ? new Date(evt.timestamp).toLocaleTimeString() : ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
