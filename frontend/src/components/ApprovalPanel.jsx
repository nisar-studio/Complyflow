import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck, Clock, CheckCircle2, XCircle, RotateCcw, AlertTriangle,
  Send, Loader2, ChevronDown, ChevronUp, User, Calendar
} from 'lucide-react';
import api from '../api/client';

const STATUS_CONFIG = {
  PENDING: { color: 'yellow', icon: Clock, label: 'Pending Approval', bg: 'bg-yellow-500/10 border-yellow-500/30', text: 'text-yellow-400', badge: 'bg-yellow-500/20 text-yellow-300' },
  APPROVED: { color: 'emerald', icon: CheckCircle2, label: 'Approved', bg: 'bg-emerald-500/10 border-emerald-500/30', text: 'text-emerald-400', badge: 'bg-emerald-500/20 text-emerald-300' },
  REJECTED: { color: 'red', icon: XCircle, label: 'Rejected', bg: 'bg-red-500/10 border-red-500/30', text: 'text-red-400', badge: 'bg-red-500/20 text-red-300' },
  WITHDRAWN: { color: 'slate', icon: RotateCcw, label: 'Withdrawn', bg: 'bg-slate-500/10 border-slate-500/30', text: 'text-slate-400', badge: 'bg-slate-500/20 text-slate-300' },
  SUPERSEDED: { color: 'blue', icon: AlertTriangle, label: 'Superseded', bg: 'bg-blue-500/10 border-blue-500/30', text: 'text-blue-400', badge: 'bg-blue-500/20 text-blue-300' },
};

function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status];
  if (!config) return <span className="text-xs text-slate-500">Unknown</span>;
  const Icon = config.icon;
  return (
    <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${config.badge}`}>
      <Icon className="w-3.5 h-3.5" />
      <span>{config.label}</span>
    </span>
  );
}

function formatTime(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dateStr;
  }
}

export default function ApprovalPanel({ projectId, projectRole, currentUser }) {
  const [currentApproval, setCurrentApproval] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const canSubmit = projectRole === 'ADMIN' || projectRole === 'AUDITOR' || projectRole === 'REVIEWER';
  const canDecide = projectRole === 'ADMIN' || projectRole === 'AUDITOR' || projectRole === 'REVIEWER';
  const canWithdraw = projectRole === 'ADMIN' || projectRole === 'AUDITOR' || projectRole === 'REVIEWER';

  const loadApproval = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.getCurrentApproval(projectId);
      setCurrentApproval(data);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to load approval status');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api.listApprovals(projectId);
      setHistory(data);
    } catch (err) {
      console.error('Failed to load approval history:', err);
    }
  }, [projectId]);

  useEffect(() => {
    loadApproval();
  }, [loadApproval]);

  useEffect(() => {
    if (showHistory) loadHistory();
  }, [showHistory, loadHistory]);

  const handleAction = async (actionLabel, actionFn, successMsg) => {
    setActionLoading(actionLabel);
    setError(null);
    setSuccess('');
    try {
      await actionFn();
      setSuccess(successMsg);
      setTimeout(() => setSuccess(''), 3000);
      await loadApproval();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Action failed';
      if (err.response?.status === 409) {
        setError('Conflict: approval state changed. Refreshing...');
        await loadApproval();
      } else {
        setError(msg);
      }
    } finally {
      setActionLoading(null);
    }
  };

  const handleSubmit = () => {
    if (!currentApproval?.latest_run_id) return;
    handleAction('submit',
      () => api.submitApproval(projectId, currentApproval.latest_run_id),
      'Approval request submitted.'
    );
  };

  const handleApprove = () => {
    if (!currentApproval?.latest_run_id) return;
    handleAction('approve',
      () => api.approveApproval(projectId, currentApproval.latest_run_id),
      'Verification run approved.'
    );
  };

  const handleReject = () => {
    if (!currentApproval?.latest_run_id || rejectReason.trim().length < 10) return;
    handleAction('reject',
      () => api.rejectApproval(projectId, currentApproval.latest_run_id, rejectReason.trim()),
      'Approval request rejected.'
    );
    setRejectReason('');
    setShowRejectForm(false);
  };

  const handleWithdraw = () => {
    if (!currentApproval?.latest_run_id) return;
    handleAction('withdraw',
      () => api.withdrawApproval(projectId, currentApproval.latest_run_id),
      'Approval request withdrawn.'
    );
  };

  if (loading) {
    return (
      <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center space-x-3">
        <Loader2 className="w-5 h-5 animate-spin text-brand-400" />
        <span className="text-sm text-slate-400">Loading approval status...</span>
      </div>
    );
  }

  const approval = currentApproval?.approval;
  const latestRunId = currentApproval?.latest_run_id;
  const latestRunNumber = currentApproval?.latest_run_number;
  const hasRuns = !!latestRunId;
  const hasApproval = !!approval;
  const status = approval?.status;
  const isSubmitter = approval?.submitted_by === currentUser?.user_id;

  // Determine which controls to show
  const showSubmit = canSubmit && hasRuns && (!hasApproval || status === 'REJECTED' || status === 'WITHDRAWN' || status === 'SUPERSEDED');
  const showApprove = canDecide && hasApproval && status === 'PENDING' && !isSubmitter;
  const showReject = canDecide && hasApproval && status === 'PENDING' && !isSubmitter;
  const showWithdraw = canWithdraw && hasApproval && (status === 'PENDING' || status === 'APPROVED') && (isSubmitter || projectRole === 'ADMIN');
  const showResubmit = canSubmit && hasApproval && status === 'REJECTED';

  return (
    <div className="space-y-4">
      {/* Current Approval Status */}
      <div className={`p-5 rounded-xl border ${hasApproval && STATUS_CONFIG[status] ? STATUS_CONFIG[status].bg : 'bg-slate-900 border-slate-800'}`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-brand-400" />
            <h3 className="text-sm font-bold text-white">Approval Status</h3>
          </div>
          {hasApproval && <StatusBadge status={status} />}
          {!hasApproval && (
            <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-700/50 text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              <span>No Approval</span>
            </span>
          )}
        </div>

        {hasRuns && (
          <div className="text-xs text-slate-400 mb-3">
            Verification Run: <span className="font-mono text-slate-300">{latestRunId}</span>
            {latestRunNumber && <span className="ml-1">(#{latestRunNumber})</span>}
          </div>
        )}

        {!hasRuns && (
          <p className="text-xs text-slate-400">No verification runs available.</p>
        )}

        {hasApproval && (
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center space-x-2 text-slate-400">
              <User className="w-3.5 h-3.5" />
              <span>Submitted by: <span className="text-slate-300">{approval.submitted_by}</span></span>
              <span className="text-slate-600">•</span>
              <Calendar className="w-3.5 h-3.5" />
              <span>{formatTime(approval.submitted_at)}</span>
            </div>
            {approval.decision_by && (
              <div className="flex items-center space-x-2 text-slate-400">
                <User className="w-3.5 h-3.5" />
                <span>
                  {status === 'APPROVED' ? 'Approved' : status === 'REJECTED' ? 'Rejected' : 'Decided'} by:{' '}
                  <span className="text-slate-300">{approval.decision_by}</span>
                </span>
                <span className="text-slate-600">•</span>
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatTime(approval.decision_at)}</span>
              </div>
            )}
            {approval.reason && (
              <div className="mt-2 p-2 rounded-lg bg-slate-800/50 text-slate-300">
                <span className="text-xs font-semibold text-slate-400">Reason: </span>
                {approval.reason}
              </div>
            )}
          </div>
        )}

        {!hasApproval && hasRuns && (
          <p className="text-xs text-slate-400 mt-1">
            No approval submitted for current verification run.
          </p>
        )}


      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/60 text-xs text-red-300 flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {showSubmit && (
          <button
            onClick={handleSubmit}
            disabled={actionLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-500 text-white shadow-md transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            {actionLoading === 'submit' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Submit for Approval</span>
          </button>
        )}

        {showResubmit && (
          <button
            onClick={handleSubmit}
            disabled={actionLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-500 text-white shadow-md transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            {actionLoading === 'submit' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Re-submit for Approval</span>
          </button>
        )}

        {showApprove && (
          <button
            onClick={handleApprove}
            disabled={actionLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            {actionLoading === 'approve' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>Approve</span>
          </button>
        )}

        {showReject && !showRejectForm && (
          <button
            onClick={() => setShowRejectForm(true)}
            disabled={actionLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white shadow-md transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Reject</span>
          </button>
        )}

        {showWithdraw && (
          <button
            onClick={handleWithdraw}
            disabled={actionLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-700 hover:bg-slate-600 text-slate-200 border border-slate-600 transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            {actionLoading === 'withdraw' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>Withdraw</span>
          </button>
        )}
      </div>

      {/* Reject Form */}
      {showRejectForm && (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <label className="block text-xs font-semibold text-slate-300">
            Rejection Reason <span className="text-red-400">*</span>
            <span className="text-slate-500 ml-1">(min 10 characters)</span>
          </label>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-500/50 focus:border-red-500 resize-none"
            placeholder="Explain why this approval request is being rejected..."
          />
          <div className="flex items-center space-x-2">
            <button
              onClick={handleReject}
              disabled={rejectReason.trim().length < 10 || actionLoading}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-500 text-white disabled:opacity-50 transition-all"
            >
              {actionLoading === 'reject' ? <Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> : null}
              Confirm Rejection
            </button>
            <button
              onClick={() => { setShowRejectForm(false); setRejectReason(''); }}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:bg-slate-800 transition-all"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* History Toggle */}
      <button
        onClick={() => setShowHistory(!showHistory)}
        className="flex items-center space-x-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
      >
        {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>Approval History</span>
      </button>

      {/* History Panel */}
      {showHistory && history && (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <h4 className="text-xs font-bold text-slate-300">Decision History</h4>
          {history.decisions && history.decisions.length > 0 ? (
            <div className="space-y-2">
              {history.decisions.map((d) => (
                <div key={d.decision_id} className="flex items-start space-x-3 p-2 rounded-lg bg-slate-800/50">
                  <StatusBadge status={d.action === 'SUBMITTED' ? 'PENDING' : d.action === 'APPROVED' ? 'APPROVED' : d.action === 'REJECTED' ? 'REJECTED' : d.action === 'WITHDRAWN' ? 'WITHDRAWN' : 'SUPERSEDED'} />
                  <div className="text-xs text-slate-400 flex-1">
                    <span className="text-slate-300">{d.actor_id}</span>
                    <span className="mx-1">•</span>
                    <span>{formatTime(d.created_at)}</span>
                    {d.reason && (
                      <span className="block mt-1 text-slate-500 italic">{d.reason}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No approval history for this project.</p>
          )}
        </div>
      )}
    </div>
  );
}
