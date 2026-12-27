import React, { useState, useEffect, useCallback } from 'react';
import { X, Users, Plus, Trash2, RefreshCw, AlertCircle, CheckCircle2, Shield } from 'lucide-react';
import api from '../api/client';

const ROLES = ['ADMIN', 'AUDITOR', 'REVIEWER', 'VIEWER'];

const ROLE_COLORS = {
  ADMIN:    'text-brand-700 bg-brand-50 border-brand-200',
  AUDITOR:  'text-sky-700 bg-sky-50 border-sky-200',
  REVIEWER: 'text-amber-800 bg-amber-50 border-amber-200',
  VIEWER:   'text-slate-600 bg-slate-100 border-slate-200',
};

export default function ProjectMembersModal({ projectId, onClose }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState('REVIEWER');
  const [adding, setAdding] = useState(false);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.listMembers(projectId);
      setMembers(list || []);
    } catch {
      setError('Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!addEmail.trim()) return;
    setAdding(true);
    setError('');
    setSuccess('');
    try {
      await api.addMember(projectId, addEmail.trim(), addRole);
      setSuccess(`${addEmail.trim()} added as ${addRole}.`);
      setAddEmail('');
      await loadMembers();
    } catch (e) {
      setError(e?.response?.data?.error?.message || 'Failed to add member.');
    } finally {
      setAdding(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    setError('');
    setSuccess('');
    try {
      await api.updateMemberRole(projectId, userId, newRole);
      setSuccess('Role updated.');
      await loadMembers();
    } catch (e) {
      setError(e?.response?.data?.error?.message || 'Failed to update role.');
    }
  };

  const handleRemove = async (userId, memberName) => {
    if (!window.confirm(`Remove ${memberName} from this project?`)) return;
    setError('');
    setSuccess('');
    try {
      await api.removeMember(projectId, userId);
      setSuccess(`${memberName} removed.`);
      await loadMembers();
    } catch (e) {
      setError(e?.response?.data?.error?.message || 'Failed to remove member.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-elevated overflow-hidden animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-brand-600" />
            <h2 className="text-base font-display font-bold text-slate-900">Project Members</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleAddMember} className="flex gap-2">
            <input
              type="email"
              required
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              placeholder="user@company.com"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition"
            />
            <select
              value={addRole}
              onChange={(e) => setAddRole(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-700 focus:bg-white focus:border-brand-500 focus:outline-none transition"
            >
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button
              type="submit"
              disabled={adding}
              className="flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition"
            >
              {adding ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Add
            </button>
          </form>

          {loading ? (
            <div className="flex items-center justify-center py-8 text-slate-500 text-sm gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-brand-600" /> Loading members…
            </div>
          ) : members.length === 0 ? (
            <p className="text-center text-slate-500 text-sm py-6">No members found.</p>
          ) : (
            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <Shield className="w-3.5 h-3.5 text-brand-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{m.name || m.email}</p>
                      <p className="text-xs text-slate-500 truncate">{m.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.user_id, e.target.value)}
                      className={`rounded-lg border px-2 py-1 text-xs font-mono uppercase font-semibold ${ROLE_COLORS[m.role] || ROLE_COLORS.VIEWER} focus:outline-none transition`}
                    >
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <button
                      onClick={() => handleRemove(m.user_id, m.name || m.email)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                      title="Remove member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
