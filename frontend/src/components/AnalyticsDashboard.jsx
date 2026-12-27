import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, AlertTriangle, CheckCircle2, Clock, FileText, Users, Shield, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import api from '../api/client';

// ── Mini Bar Chart (pure CSS) ───────────────────────────────
function MiniBarChart({ data, maxVal }) {
  if (!data || data.length === 0) return <p className="text-xs text-slate-500">No data</p>;
  const max = maxVal || Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-1.5 h-24 pt-2">
      {data.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1 min-w-0" title={`${d.label}: ${d.value}`}>
          <span className="text-[10px] font-mono font-semibold text-slate-600">{d.value}</span>
          <div
            className="w-full max-w-[48px] rounded-t-md transition-all duration-300"
            style={{
              height: `${Math.max((d.value / max) * 60, 3)}px`,
              backgroundColor: d.color || '#0b5f59',
            }}
          />
          <span className="text-[9px] font-mono text-slate-500 truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// ── Score Trend Line (pure SVG) ─────────────────────────────
function ScoreTrendLine({ data }) {
  if (!data || data.length === 0) return <p className="text-xs text-slate-500">No verification runs yet</p>;
  return (
    <div className="relative h-28 w-full pb-4">
      <svg className="w-full h-full" viewBox={`0 0 ${Math.max(data.length * 50, 100)} 100`} preserveAspectRatio="none">
        {/* Grid lines */}
        {[0, 25, 50, 75, 100].map(v => (
          <line key={v} x1="0" y1={100 - v} x2="100%" y2={100 - v} stroke="#e2e8f0" strokeWidth="0.75" strokeDasharray="2,4" />
        ))}
        {/* Polyline */}
        <polyline
          fill="none"
          stroke="#0b5f59"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={data.map((d, i) => {
            const x = data.length === 1 ? 50 : (i / (data.length - 1)) * 100;
            const y = 100 - d.score;
            return `${x},${y}`;
          }).join(' ')}
        />
        {/* Data points */}
        {data.map((d, i) => {
          const x = data.length === 1 ? 50 : (i / (data.length - 1)) * 100;
          const y = 100 - d.score;
          return (
            <g key={i}>
              <circle cx={`${x}%`} cy={y} r="3.5" fill="#0b5f59" stroke="#fffdf9" strokeWidth="1.5" />
              <title>Run #{d.run_number}: {d.score}%</title>
            </g>
          );
        })}
      </svg>
      {/* Labels */}
      <div className="absolute bottom-0 left-0 right-0 flex justify-between px-1">
        {data.map((d, i) => (
          <span key={i} className="text-[9px] font-mono text-slate-500">R{d.run_number}</span>
        ))}
      </div>
    </div>
  );
}

// ── Donut/Pie via CSS ───────────────────────────────────────
function StatusRing({ segments, size = 64 }) {
  if (!segments || segments.length === 0) return null;
  const total = segments.reduce((s, seg) => s + seg.value, 0) || 1;
  let cumPct = 0;
  const gradientParts = segments.map(seg => {
    const pct = (seg.value / total) * 100;
    const start = cumPct;
    cumPct += pct;
    return `${seg.color} ${start}% ${cumPct}%`;
  });
  const gradient = `conic-gradient(${gradientParts.join(', ')})`;
  return (
    <div
      className="rounded-full flex items-center justify-center shadow-inner"
      style={{
        width: size,
        height: size,
        background: gradient,
      }}
    >
      <div className="rounded-full bg-white flex items-center justify-center shadow-sm" style={{ width: size - 10, height: size - 10 }}>
        <span className="text-xs font-mono font-bold text-slate-900">{total}</span>
      </div>
    </div>
  );
}

// ── Stat Card ───────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, sub, color = 'text-slate-900' }) {
  const isHex = typeof color === 'string' && color.startsWith('#');
  return (
    <div className="p-4 rounded-xl bg-canvas-card border border-canvas-border shadow-card flex items-center gap-3.5">
      {Icon && (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 shrink-0">
          <Icon className="w-5 h-5" style={{ color: isHex ? color : '#0b5f59' }} />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-[10px] font-mono font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
        <p className={`text-xl font-bold font-mono ${isHex ? '' : color}`} style={isHex ? { color } : undefined}>{value}</p>
        {sub && <p className="text-[10px] text-slate-500 truncate">{sub}</p>}
      </div>
    </div>
  );
}

// ── Legend Item ──────────────────────────────────────────────
function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-3 mt-3 pt-2.5 border-t border-slate-100">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
          <span className="text-[11px] text-slate-600 font-medium">{item.label}: <span className="font-mono font-semibold text-slate-900">{item.value}</span></span>
        </div>
      ))}
    </div>
  );
}

// ── Main Analytics Dashboard ────────────────────────────────
export default function AnalyticsDashboard({ projectId }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadAnalytics();
  }, [projectId]);

  const loadAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getProjectAnalytics(projectId);
      setAnalytics(data);
    } catch (err) {
      console.error('Failed to load analytics:', err);
      setError(err.response?.data?.detail || err.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 bg-canvas-card border border-canvas-border rounded-2xl shadow-card">
        <div className="w-6 h-6 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin" />
        <p className="text-xs font-mono text-slate-500">Loading analytics...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!analytics) return null;

  const { score_trend, requirement_status, issue_severity, task_status, audit_summary, remediation_effectiveness, documents_analyzed, override_impact, framework_coverage } = analytics;

  // Prepare chart data
  const reqChartData = requirement_status ? Object.entries(requirement_status.ai_baseline || {}).map(([k, v]) => ({
    label: k.slice(0, 6),
    value: v,
    color: k === 'SATISFIED' ? '#059669' : k === 'MISSING' ? '#d97706' : k === 'CONFLICT' ? '#7c3aed' : k === 'PARTIAL' ? '#0284c7' : '#64748b',
  })) : [];

  const issueChartData = issue_severity ? Object.entries(issue_severity.by_severity || {}).map(([k, v]) => ({
    label: k.slice(0, 6),
    value: v,
    color: k === 'CRITICAL' ? '#dc2626' : k === 'HIGH' ? '#ea580c' : k === 'MEDIUM' ? '#d97706' : '#64748b',
  })) : [];

  const taskStatusData = task_status ? Object.entries(task_status.by_status || {}).map(([k, v]) => ({
    label: k.slice(0, 6),
    value: v,
    color: k === 'RESOLVED' ? '#059669' : '#d97706',
  })) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-brand-50 border border-brand-200 text-brand-700">
            <BarChart3 className="w-5 h-5" />
          </div>
          <h3 className="text-lg font-display font-bold text-slate-900">Enterprise Compliance Analytics</h3>
        </div>
        <button
          onClick={loadAnalytics}
          className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 shadow-sm transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Key Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <StatCard
          icon={Shield}
          label="Current Score"
          value={`${Math.round(analytics.current_score || 0)}%`}
          sub={analytics.overall_status}
          color={analytics.current_score >= 80 ? '#059669' : analytics.current_score >= 50 ? '#b45309' : '#dc2626'}
        />
        <StatCard
          icon={TrendingUp}
          label="Verification Runs"
          value={analytics.total_verification_runs || 0}
          sub="Total snapshots"
        />
        <StatCard
          icon={CheckCircle2}
          label="Resolution Rate"
          value={`${task_status?.resolution_rate || 0}%`}
          sub={`${task_status?.resolved_count || 0}/${task_status?.total || 0} tasks`}
          color="#059669"
        />
        <StatCard
          icon={FileText}
          label="Documents"
          value={documents_analyzed?.total_documents || 0}
          sub={`${documents_analyzed?.total_chunks || 0} chunks analyzed`}
        />
      </div>

      {/* Score Trend */}
      {score_trend && score_trend.length > 0 && (
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-brand-600" />
            Compliance Score Trend
          </h4>
          <ScoreTrendLine data={score_trend} />
          <div className="flex flex-wrap gap-4 mt-3 text-[11px] font-mono text-slate-500">
            {score_trend.map(s => (
              <span key={s.run_number}>
                Run #{s.run_number}: <span className="text-slate-900 font-semibold">{s.score}%</span> ({s.trigger?.replace('_', ' ')})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Two-column: Requirements + Issues */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Requirement Status */}
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Requirement Status</h4>
          <MiniBarChart data={reqChartData} />
          <Legend items={reqChartData.map(d => ({ color: d.color, label: d.label, value: d.value }))} />
          {requirement_status?.has_overrides && (
            <p className="text-[11px] font-medium text-sky-700 mt-2">
              ✓ {requirement_status.override_count} auditor override(s) applied
            </p>
          )}
        </div>

        {/* Issue Severity */}
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Issue Severity Distribution</h4>
          <MiniBarChart data={issueChartData} />
          <Legend items={issueChartData.map(d => ({ color: d.color, label: d.label, value: d.value }))} />
          {issue_severity?.by_gap_type && Object.keys(issue_severity.by_gap_type).length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Gap Types:</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(issue_severity.by_gap_type).map(([type, count]) => (
                  <span key={type} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
                    {type.replace(/_/g, ' ')}: {count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Two-column: Tasks + Audit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Task Status */}
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-600" />
            Remediation Tasks
          </h4>
          <MiniBarChart data={taskStatusData} />
          <Legend items={taskStatusData.map(d => ({ color: d.color, label: d.label, value: d.value }))} />
          {task_status?.by_severity && (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {Object.entries(task_status.by_severity).map(([sev, count]) => (
                <div key={sev} className="text-center p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-mono text-slate-500 block">{sev}</span>
                  <span className="text-sm font-bold font-mono text-slate-900">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Audit Activity */}
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-brand-600" />
            Audit Activity
          </h4>
          {audit_summary?.by_actor_type && (
            <div className="space-y-2">
              {Object.entries(audit_summary.by_actor_type).map(([actor, count]) => (
                <div key={actor} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-slate-600 font-medium">{actor.replace(/_/g, ' ')}</span>
                  <span className="font-mono font-bold text-slate-900">{count}</span>
                </div>
              ))}
            </div>
          )}
          {audit_summary?.by_severity && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-2">By Severity:</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(audit_summary.by_severity).map(([sev, count]) => (
                  <span
                    key={sev}
                    className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border ${
                      sev === 'ERROR'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : sev === 'WARNING'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {sev}: {count}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-500">Event Types</span>
              <span className="text-slate-900 font-mono font-semibold">{audit_summary?.by_event_type ? Object.keys(audit_summary.by_event_type).length : 0} types</span>
            </div>
          </div>
        </div>
      </div>

      {/* Remediation Effectiveness */}
      {remediation_effectiveness && remediation_effectiveness.total_runs > 0 && (
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Remediation Effectiveness</h4>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="text-center p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-xs font-medium text-emerald-800 block">Resolved Gaps</span>
              <span className="text-lg font-bold font-mono text-emerald-700">{remediation_effectiveness.total_resolved_gaps}</span>
            </div>
            <div className="text-center p-3 rounded-xl bg-amber-50 border border-amber-200">
              <span className="text-xs font-medium text-amber-800 block">Remaining Gaps</span>
              <span className="text-lg font-bold font-mono text-amber-700">{remediation_effectiveness.total_remaining_gaps}</span>
            </div>
            <div className="text-center p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-medium text-slate-600 block">Total Runs</span>
              <span className="text-lg font-bold font-mono text-slate-900">{remediation_effectiveness.total_runs}</span>
            </div>
          </div>
          {remediation_effectiveness.gap_resolution_history?.length > 0 && (
            <div className="space-y-1.5">
              {remediation_effectiveness.gap_resolution_history.map(h => (
                <div key={h.run_number} className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-slate-500 w-16">Run #{h.run_number}</span>
                  <span className="text-emerald-700 font-semibold">✓ {h.resolved_count} resolved</span>
                  <span className="text-amber-700 font-semibold">○ {h.remaining_count} remaining</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Auditor Override Impact */}
      {override_impact?.has_overrides && (
        <div className="p-5 rounded-2xl bg-white border border-sky-200 shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-600" />
            Auditor Override Impact
          </h4>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <div className="text-center px-4 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">AI Score</span>
              <span className="text-lg font-mono font-bold text-slate-900">{override_impact.ai_score}%</span>
            </div>
            <span className="text-slate-400 font-bold">→</span>
            <div className="text-center px-4 py-2 rounded-xl bg-sky-50 border border-sky-200">
              <span className="text-[10px] font-semibold uppercase text-sky-700 block">Adjusted</span>
              <span className="text-lg font-mono font-bold text-sky-700">{override_impact.auditor_adjusted_score}%</span>
            </div>
            <span className={`text-xs font-mono font-bold flex items-center gap-1 px-2.5 py-1 rounded-full border ${override_impact.score_delta > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : override_impact.score_delta < 0 ? 'bg-red-50 text-red-700 border-red-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
              {override_impact.score_delta > 0 ? <ArrowUp className="w-3 h-3" /> : override_impact.score_delta < 0 ? <ArrowDown className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
              {override_impact.score_delta > 0 ? '+' : ''}{override_impact.score_delta}%
            </span>
          </div>
          {override_impact.overrides?.length > 0 && (
            <div className="space-y-1.5 mt-2">
              {override_impact.overrides.map((o, i) => (
                <div key={i} className="text-[11px] font-mono flex items-center gap-2 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                  <span className="text-slate-900 font-bold">{o.requirement_id}</span>
                  <span className="text-slate-500">{o.original_status}</span>
                  <span className="text-slate-400">→</span>
                  <span className="text-sky-700 font-bold">{o.overridden_status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Framework Coverage */}
      {framework_coverage?.framework_name && (
        <div className="p-5 rounded-2xl bg-canvas-card border border-canvas-border shadow-card">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Framework Coverage</h4>
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-xs text-slate-500">Active Framework</span>
              <p className="text-sm font-bold text-slate-900">{framework_coverage.framework_name} v{framework_coverage.framework_version}</p>
            </div>
            <div className="text-center px-4 py-2 rounded-xl bg-brand-50 border border-brand-200">
              <span className="text-[10px] font-semibold uppercase text-brand-700 block">Coverage</span>
              <span className="text-lg font-mono font-bold text-brand-700">{framework_coverage.coverage_pct}%</span>
            </div>
            <div className="text-center px-4 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">Requirements</span>
              <span className="text-lg font-mono font-bold text-slate-900">{framework_coverage.total_requirements}</span>
            </div>
          </div>
          {framework_coverage.category_breakdown && Object.keys(framework_coverage.category_breakdown).length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
              {Object.entries(framework_coverage.category_breakdown).map(([cat, count]) => (
                <span key={cat} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700">
                  {cat}: {count}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
