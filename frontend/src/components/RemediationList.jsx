import React, { useState, useMemo } from "react";
import { CheckCircle2, Search, Filter, RotateCcw, AlertTriangle, AlertCircle, Undo2, CheckSquare, Loader2, UserPlus, User, Clock, Calendar, Square } from "lucide-react";
import TaskUploadPanel from "./TaskUploadPanel";
import api from "../api/client";

export default function RemediationList({ tasks = [], projectId, requirements = [], members = [], isAnalyzing = false }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [updatingTaskId, setUpdatingTaskId] = useState(null);
  const [assigningTaskId, setAssigningTaskId] = useState(null);
  const [editingDueDateTaskId, setEditingDueDateTaskId] = useState(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [taskError, setTaskError] = useState(null);
  const [taskSuccess, setTaskSuccess] = useState(null);

  const handleToggleTaskStatus = async (task, e) => {
    e.stopPropagation();
    const newStatus = task.status === "RESOLVED" ? "OPEN" : "RESOLVED";
    setUpdatingTaskId(task.task_id);
    setTaskError(null);
    setTaskSuccess(null);
    try {
      await api.updateTaskStatus(projectId, task.task_id, newStatus);
      task.status = newStatus;
      setTaskSuccess(`Task ${task.task_id} ${newStatus === "RESOLVED" ? "resolved" : "reopened"} successfully.`);
      setTimeout(() => setTaskSuccess(null), 3000);
    } catch (err) {
      setTaskError(err.response?.data?.detail || err.message || "Failed to update task status");
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleAssignTask = async (task, userId) => {
    setAssigningTaskId(task.task_id);
    try {
      await api.assignTask(projectId, task.task_id, userId);
      task.assigned_to = userId;
      setTaskSuccess(`Task ${task.task_id} assigned successfully.`);
      setTimeout(() => setTaskSuccess(null), 3000);
    } catch (err) {
      setTaskError(err.response?.data?.detail || err.message || "Failed to assign task");
    } finally {
      setAssigningTaskId(null);
    }
  };

  const handleSetDueDate = async (task, newDueDate) => {
    setEditingDueDateTaskId(null);
    try {
      await api.setTaskDueDate(projectId, task.task_id, newDueDate || null);
      task.due_date = newDueDate || undefined;
      setTaskSuccess(newDueDate ? `Due date updated for ${task.task_id}.` : `Due date cleared for ${task.task_id}.`);
      setTimeout(() => setTaskSuccess(null), 3000);
    } catch (err) {
      setTaskError(err.response?.data?.detail || err.message || "Failed to update due date");
    }
  };

  const isOverdue = (task) => {
    if (!task.due_date || task.status === "RESOLVED") return false;
    try {
      const due = new Date(task.due_date);
      return due < new Date();
    } catch {
      return false;
    }
  };

  const toggleTaskSelection = (taskId) => {
    setSelectedTaskIds(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedTaskIds.size === filteredTasks.length) {
      setSelectedTaskIds(new Set());
    } else {
      setSelectedTaskIds(new Set(filteredTasks.map(t => t.task_id)));
    }
  };

  const handleBulkStatus = async (newStatus) => {
    if (selectedTaskIds.size === 0) return;
    setBulkLoading(true);
    setTaskError(null);
    try {
      const ids = Array.from(selectedTaskIds);
      await api.bulkUpdateTaskStatus(projectId, ids, newStatus);
      ids.forEach(id => {
        const task = tasks.find(t => t.task_id === id);
        if (task) task.status = newStatus;
      });
      setSelectedTaskIds(new Set());
      setTaskSuccess(`${ids.length} task(s) ${newStatus === "RESOLVED" ? "resolved" : "reopened"} successfully.`);
      setTimeout(() => setTaskSuccess(null), 3000);
    } catch (err) {
      setTaskError(err.response?.data?.detail || err.message || "Bulk status update failed");
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkAssign = async (userId) => {
    if (selectedTaskIds.size === 0 || !userId) return;
    setBulkLoading(true);
    setTaskError(null);
    try {
      const ids = Array.from(selectedTaskIds);
      await api.bulkAssignTasks(projectId, ids, userId);
      ids.forEach(id => {
        const task = tasks.find(t => t.task_id === id);
        if (task) task.assigned_to = userId;
      });
      setSelectedTaskIds(new Set());
      setTaskSuccess(`${ids.length} task(s) assigned successfully.`);
      setTimeout(() => setTaskSuccess(null), 3000);
    } catch (err) {
      setTaskError(err.response?.data?.detail || err.message || "Bulk assignment failed");
    } finally {
      setBulkLoading(false);
    }
  };

  const formatDueDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    } catch {
      return dateStr;
    }
  };

  const getSeverityBadge = (severity) => {
    const s = (severity || "MEDIUM").toUpperCase();
    const styles = {
      CRITICAL: "bg-red-50 text-red-700 border-red-200",
      HIGH: "bg-orange-50 text-orange-700 border-orange-200",
      MEDIUM: "bg-amber-50 text-amber-800 border-amber-200",
      LOW: "bg-slate-100 text-slate-600 border-slate-200",
    };
    return (
      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border uppercase ${styles[s] || styles.MEDIUM}`}>
        {s} SEVERITY
      </span>
    );
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const titleMatch = (t.title || "").toLowerCase().includes(q);
        const descMatch = (t.description || "").toLowerCase().includes(q);
        const idMatch = (t.task_id || "").toLowerCase().includes(q);
        const reqMatch = (t.related_requirement_id || "").toLowerCase().includes(q);
        if (!titleMatch && !descMatch && !idMatch && !reqMatch) return false;
      }
      if (severityFilter !== "ALL" && (t.severity || "MEDIUM").toUpperCase() !== severityFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && (t.status || "OPEN").toUpperCase() !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [tasks, searchQuery, severityFilter, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: tasks.length,
      critical: tasks.filter(t => (t.severity || "").toUpperCase() === "CRITICAL").length,
      high: tasks.filter(t => (t.severity || "").toUpperCase() === "HIGH").length,
      medium: tasks.filter(t => (t.severity || "").toUpperCase() === "MEDIUM").length,
    };
  }, [tasks]);

  return (
    <div className="bg-canvas-card border border-canvas-border rounded-2xl p-6 shadow-card space-y-6">
      {/* TASK STATUS FEEDBACK */}
      {taskSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center space-x-2 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{taskSuccess}</span>
        </div>
      )}
      {taskError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between text-xs text-red-700">
          <span>{taskError}</span>
          <button onClick={() => setTaskError(null)} className="text-red-600 hover:text-red-900">✕</button>
        </div>
      )}

      {/* HEADER & COUNTS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-lg font-display font-bold text-slate-900">Prioritized Remediation Plan</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Actionable tasks created by the agent to resolve compliance gaps
          </p>
        </div>
        <div className="flex items-center space-x-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
            {tasks.length} Action Items
          </span>
          {counts.critical > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 font-semibold">
              {counts.critical} Critical
            </span>
          )}
        </div>
      </div>

      {/* FILTER BAR */}
      {tasks.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs font-mono">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              placeholder="Search tasks by ID, title, description, or requirement..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          <div className="flex items-center space-x-2">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="bg-white border border-slate-300 text-slate-700 rounded-lg p-1.5 focus:outline-none focus:border-brand-600"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical ({counts.critical})</option>
              <option value="HIGH">High ({counts.high})</option>
              <option value="MEDIUM">Medium ({counts.medium})</option>
              <option value="LOW">Low</option>
            </select>

            {(searchQuery || severityFilter !== "ALL") && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSeverityFilter("ALL");
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                title="Reset Filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            {projectId && (
              <button
                onClick={toggleSelectAll}
                className={`p-1.5 transition-all ${
                  selectedTaskIds.size === filteredTasks.length && filteredTasks.length > 0
                    ? "text-brand-600 hover:text-brand-700"
                    : "text-slate-500 hover:text-slate-900"
                }`}
                title={selectedTaskIds.size === filteredTasks.length ? "Deselect all" : "Select all"}
              >
                {selectedTaskIds.size === filteredTasks.length && filteredTasks.length > 0 ? (
                  <CheckSquare className="w-4 h-4" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* BULK ACTION BAR */}
      {projectId && selectedTaskIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs font-mono">
          <span className="text-brand-800 font-bold">
            {selectedTaskIds.size} task(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              onClick={() => handleBulkStatus("RESOLVED")}
              disabled={bulkLoading}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 shadow-sm"
            >
              {bulkLoading ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : null}
              Bulk Resolve
            </button>
            <button
              onClick={() => handleBulkStatus("OPEN")}
              disabled={bulkLoading}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold disabled:opacity-50"
            >
              Bulk Reopen
            </button>
            {members.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleBulkAssign(e.target.value);
                }}
                disabled={bulkLoading}
                className="bg-white border border-slate-300 text-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] font-mono focus:outline-none focus:border-brand-600 disabled:opacity-50"
              >
                <option value="">Bulk assign to...</option>
                {members.filter(m => m.is_active !== false).map(m => (
                  <option key={m.user_id} value={m.user_id}>{m.name || m.email}</option>
                ))}
              </select>
            )}
            <button
              onClick={() => setSelectedTaskIds(new Set())}
              className="px-2 py-1.5 text-slate-500 hover:text-slate-900"
              title="Clear selection"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TASK LIST */}
      {tasks.length === 0 ? (
        isAnalyzing ? (
          <div className="py-12 text-center text-slate-500">
            <Clock className="w-10 h-10 mx-auto text-brand-600 mb-3 animate-pulse" />
            <h4 className="text-base font-semibold text-slate-900">Compliance Analysis in Progress</h4>
            <p className="text-xs text-slate-500 mt-1">Remediation tasks will appear here once the agent finishes evaluating your documents.</p>
          </div>
        ) : (
        <div className="py-12 text-center text-slate-500">
          <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600 mb-3" />
          <h4 className="text-base font-semibold text-slate-900">No Action Items Required!</h4>
          <p className="text-xs text-slate-500 mt-1">All compliance requirements have been fully satisfied.</p>
        </div>
        )
      ) : filteredTasks.length === 0 ? (
        <div className="py-8 text-center text-slate-500 font-mono text-xs">
          No remediation tasks match your current filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTasks.map((task) => (
            <div
              key={task.task_id}
              className={`border rounded-xl p-5 transition-all space-y-3 ${
                selectedTaskIds.has(task.task_id)
                  ? "bg-brand-50/40 border-brand-400 ring-1 ring-brand-500/20"
                  : "bg-slate-50/60 border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    {projectId && (
                      <button
                        onClick={() => toggleTaskSelection(task.task_id)}
                        className={`transition-all ${
                          selectedTaskIds.has(task.task_id)
                            ? "text-brand-600"
                            : "text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        {selectedTaskIds.has(task.task_id) ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    {getSeverityBadge(task.severity)}
                    <span className="text-xs font-mono text-brand-700 font-bold">
                      {task.task_id}
                    </span>
                    <span className="text-xs font-mono text-slate-400">+</span>
                    <span className="text-xs text-slate-600 font-mono">
                      Related: {task.related_requirement_id}
                    </span>
                  </div>
                  <h4 className="text-base font-semibold text-slate-900">{task.title}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">{task.description}</p>
                </div>
              </div>

              {/* DUE DATE INFO */}
              {projectId && (
                <div className="flex items-center gap-2 text-xs">
                  {editingDueDateTaskId === task.task_id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        defaultValue={task.due_date ? task.due_date.split("T")[0] : ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val) {
                            handleSetDueDate(task, val + "T23:59:59Z");
                          }
                        }}
                        className="bg-white border border-slate-300 text-slate-800 rounded-lg px-2.5 py-1 text-[11px] font-mono focus:outline-none focus:border-brand-600"
                      />
                      <button
                        onClick={() => {
                          if (task.due_date) handleSetDueDate(task, null);
                          else setEditingDueDateTaskId(null);
                        }}
                        className="text-[10px] text-slate-500 hover:text-slate-900 font-mono"
                      >
                        {task.due_date ? "Clear" : "Cancel"}
                      </button>
                    </div>
                  ) : task.due_date ? (
                    <span
                      onClick={() => setEditingDueDateTaskId(task.task_id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer transition-all ${
                        isOverdue(task)
                          ? "bg-red-50 border-red-200 text-red-700 hover:bg-red-100/70"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span className="font-mono text-slate-500">Due:</span>
                      <span className="font-semibold">
                        {formatDueDate(task.due_date)}
                      </span>
                      {isOverdue(task) && (
                        <span className="text-[9px] font-bold uppercase px-1 py-0.5 rounded bg-red-100 text-red-700">
                          Overdue
                        </span>
                      )}
                    </span>
                  ) : (
                    <button
                      onClick={() => setEditingDueDateTaskId(task.task_id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-all text-[11px] font-mono"
                    >
                      <Calendar className="w-3 h-3" />
                      <span>Set due date</span>
                    </button>
                  )}
                </div>
              )}

              {/* ASSIGNMENT INFO */}
              {projectId && members.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  {task.assigned_to ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700">
                      <User className="w-3 h-3 text-slate-500" />
                      <span className="font-mono text-slate-500">Assigned:</span>
                      <span className="font-semibold text-slate-900">
                        {members.find(m => m.user_id === task.assigned_to)?.name || task.assigned_to}
                      </span>
                    </span>
                  ) : (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAssignTask(task, e.target.value);
                      }}
                      disabled={assigningTaskId === task.task_id}
                      className="bg-white border border-slate-300 text-slate-700 rounded-lg px-2.5 py-1 text-[11px] font-mono focus:outline-none focus:border-brand-600 disabled:opacity-50"
                    >
                      <option value="">Assign to member...</option>
                      {members.filter(m => m.is_active !== false).map(m => (
                        <option key={m.user_id} value={m.user_id}>{m.name || m.email}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* RESOLVE / REOPEN BUTTON */}
              {projectId && (
                <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-200">
                  <button
                    onClick={(e) => handleToggleTaskStatus(task, e)}
                    disabled={updatingTaskId === task.task_id}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all disabled:opacity-50 ${
                      task.status === "RESOLVED"
                        ? "bg-white hover:bg-slate-100 text-slate-700 border border-slate-300"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                    }`}
                  >
                    {updatingTaskId === task.task_id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : task.status === "RESOLVED" ? (
                      <Undo2 className="w-3.5 h-3.5" />
                    ) : (
                      <CheckSquare className="w-3.5 h-3.5" />
                    )}
                    <span>{task.status === "RESOLVED" ? "Reopen" : "Mark Resolved"}</span>
                  </button>
                  <span className="text-[10px] font-mono text-slate-500">
                    {task.status === "RESOLVED" ? "This task has been completed" : "Upload evidence and mark when done"}
                  </span>
                </div>
              )}

              {projectId && (
                <TaskUploadPanel
                  projectId={projectId}
                  task={task}
                  requirements={requirements}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
