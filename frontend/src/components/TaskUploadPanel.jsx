import React, { useState, useEffect, useRef } from 'react';
import {
  Upload, Trash2, FileText, CheckCircle2, Clock, AlertCircle,
  Loader2, X, ChevronDown, ChevronUp, Paperclip,
} from 'lucide-react';
import api from '../api/client';

/**
 * TaskUploadPanel
 *
 * Renders an inline upload panel inside a remediation task card.
 * Shows existing uploads and lets the auditor add / remove evidence files.
 *
 * Props:
 *   projectId  – string
 *   task       – task object (must have task_id, related_requirement_id)
 *   requirements – full requirements array (for requirement_id lookup)
 */
export default function TaskUploadPanel({ projectId, task, requirements = [] }) {
  const [uploads, setUploads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [description, setDescription] = useState('');
  const fileInputRef = useRef(null);

  // Use task's related requirement as default; allow override via UI
  const defaultReqId = task?.related_requirement_id || (requirements[0]?.requirement_id ?? '');
  const [selectedReqId, setSelectedReqId] = useState(defaultReqId);

  // Refresh requirement selector when task changes
  useEffect(() => {
    setSelectedReqId(task?.related_requirement_id || (requirements[0]?.requirement_id ?? ''));
  }, [task?.task_id]);

  // Fetch existing uploads whenever panel is expanded
  useEffect(() => {
    if (expanded && projectId && task?.task_id) {
      fetchUploads();
    }
  }, [expanded, projectId, task?.task_id]);

  const fetchUploads = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listTaskUploads(projectId, task.task_id);
      setUploads(data || []);
    } catch (e) {
      setError('Failed to load uploads.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!selectedReqId) {
      setError('Please select a requirement before uploading.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      await api.uploadRemediationEvidence(
        projectId,
        task.task_id,
        selectedReqId,
        file,
        description,
      );
      setDescription('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await fetchUploads();
    } catch (e) {
      const msg =
        e?.response?.data?.detail ||
        e?.message ||
        'Upload failed. Check file type and size (max 10 MiB).';
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (uploadId) => {
    if (!window.confirm('Delete this upload? This cannot be undone.')) return;
    setError('');
    try {
      await api.deleteUpload(projectId, uploadId);
      setUploads((prev) => prev.filter((u) => u.upload_id !== uploadId));
    } catch (e) {
      setError('Delete failed.');
    }
  };

  const statusIcon = (status) => {
    if (status === 'PENDING_VERIFICATION')
      return <Clock className="w-3.5 h-3.5 text-amber-600" />;
    if (status === 'VERIFIED')
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
    return <AlertCircle className="w-3.5 h-3.5 text-slate-500" />;
  };

  const statusLabel = (status) => {
    const map = {
      PENDING_VERIFICATION: 'Pending Verification',
      VERIFIED: 'Verified',
      REJECTED: 'Rejected',
    };
    return map[status] || status;
  };

  const formatSize = (bytes) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  return (
    <div className="mt-3 border border-slate-200 rounded-xl overflow-hidden bg-white">
      {/* Header toggle */}
      <button
        onClick={() => setExpanded((p) => !p)}
        className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-50 transition-colors"
      >
        <span className="flex items-center gap-2">
          <Paperclip className="w-3.5 h-3.5 text-brand-600" />
          Evidence Uploads
          {uploads.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 font-mono text-[10px]">
              {uploads.length}
            </span>
          )}
        </span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {expanded && (
        <div className="p-4 border-t border-slate-200 bg-slate-50/60 space-y-4">
          {/* Error banner */}
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600" />
              <span>{error}</span>
              <button className="ml-auto text-red-600 hover:text-red-900" onClick={() => setError('')}>
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Upload form */}
          <div className="space-y-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Upload New Evidence
            </p>

            {/* Requirement selector */}
            <div>
              <label className="text-[10px] font-medium text-slate-600 mb-1 block">Requirement</label>
              <select
                value={selectedReqId}
                onChange={(e) => setSelectedReqId(e.target.value)}
                className="w-full rounded-lg bg-white border border-slate-300 text-slate-900 text-xs px-3 py-1.5 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
              >
                {requirements.map((r) => (
                  <option key={r.requirement_id} value={r.requirement_id}>
                    {r.requirement_id} – {r.title || r.description?.slice(0, 60) || ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Description */}
            <div>
              <label className="text-[10px] font-medium text-slate-600 mb-1 block">
                Description <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Updated insurance certificate Q3 2026"
                className="w-full rounded-lg bg-white border border-slate-300 text-slate-900 text-xs px-3 py-1.5 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 placeholder-slate-400"
              />
            </div>

            {/* File picker */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.png,.jpg,.jpeg,.txt"
              className="hidden"
              onChange={handleFileChange}
              disabled={uploading}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || !selectedReqId}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-sm transition-all"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {uploading ? 'Uploading…' : 'Choose File & Upload'}
            </button>
            <p className="text-[10px] text-slate-500">
              Accepted: PDF, DOCX, PNG, JPG, TXT — max 10 MiB
            </p>
          </div>

          {/* Existing uploads list */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 mb-2">
              Uploaded Evidence ({uploads.length})
            </p>
            {loading ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…
              </div>
            ) : uploads.length === 0 ? (
              <p className="text-xs text-slate-500 italic">No uploads yet for this task.</p>
            ) : (
              <div className="space-y-2">
                {uploads.map((u) => (
                  <div
                    key={u.upload_id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {u.filename}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {u.requirement_id} · {formatSize(u.file_size)} · {formatDate(u.uploaded_at)}
                        </p>
                        {u.description && (
                          <p className="text-[10px] text-slate-600 italic truncate">
                            {u.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="flex items-center gap-1 text-[10px] font-mono text-slate-600">
                        {statusIcon(u.upload_status)}
                        {statusLabel(u.upload_status)}
                      </span>
                      <button
                        onClick={() => handleDelete(u.upload_id)}
                        title="Delete upload"
                        className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Informational note */}
          <p className="text-[11px] text-slate-600 bg-amber-50/70 border border-amber-200/80 rounded-lg px-3 py-2">
            <span className="text-amber-800 font-semibold">Note:</span> Uploaded files are
            included as additional evidence in the next verification run. They do not automatically
            mark a requirement as Satisfied — the AI agent will re-evaluate all evidence.
          </p>
        </div>
      )}
    </div>
  );
}
