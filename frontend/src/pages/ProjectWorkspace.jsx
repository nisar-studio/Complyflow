import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ShieldCheck, Upload, CheckCircle2, AlertTriangle,
  ArrowLeft, Sparkles, Loader2, Award, History, BookOpen, Clock, Layers, BarChart3, Users
} from 'lucide-react';
import Navbar from '../components/Navbar';
import AgentActivity from '../components/AgentActivity';
import ComplianceScore from '../components/ComplianceScore';
import RequirementsList from '../components/RequirementsList';
import RemediationList from '../components/RemediationList';
import VerificationHistory from '../components/VerificationHistory';
import DocumentViewer from '../components/DocumentViewer';
import AuditTimeline from '../components/AuditTimeline';
import AnalyticsDashboard from '../components/AnalyticsDashboard';
import ApprovalPanel from '../components/ApprovalPanel';
import ProjectMembersModal from '../components/ProjectMembersModal';
import FrameworkModal from '../components/FrameworkModal';
import { useAgentEvents } from '../hooks/useAgentEvents';
import { useAuth } from '../context/AuthContext';

import api from '../api/client';


export default function ProjectWorkspace() {
  const { id: projectId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [project, setProject] = useState(null);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('activity');
  const [projectRole, setProjectRole] = useState(null);
  const [projectMembers, setProjectMembers] = useState([]);
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [showFrameworkModal, setShowFrameworkModal] = useState(false);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [remediationFiles, setRemediationFiles] = useState([]);
  const [uploadingRemediation, setUploadingRemediation] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [errorBanner, setErrorBanner] = useState(null);
  const isAnalyzing = project?.status === 'ANALYZING';
  const prevAnalyzingRef = useRef(false);

  const { events, isLive, currentTool, agentStatus, errorMessage } = useAgentEvents(projectId, isAnalyzing);

  const loadProjectData = async () => {
    try {
      const projData = await api.getProject(projectId);
      setProject(projData);

      if (user) {
        try {
          const membersData = await api.listMembers(projectId);
          setProjectMembers(membersData || []);
          const me = membersData?.find((m) => m.user_id === user.user_id);
          setProjectRole(me?.role || null);
        } catch {
          setProjectRole(null);
          setProjectMembers([]);
        }
      }

      if (projData.status !== 'ANALYZING') {
        const resultsData = await api.getResults(projectId);
        setResults(resultsData);
      }
    } catch (err) {
      console.error('Failed to load project data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjectData();
  }, [projectId]);

  useEffect(() => {
    if (prevAnalyzingRef.current && agentStatus === 'completed') {
      loadProjectData();
      setActiveTab('results');
    } else if (prevAnalyzingRef.current && agentStatus === 'error') {
      loadProjectData();
    }
    prevAnalyzingRef.current = isAnalyzing;
  }, [agentStatus, isAnalyzing]);

  const handleLoadDemoRemediation = async () => {
    setUploadingRemediation(true);
    setErrorBanner(null);
    try {
      const f1 = new File([DEMO_REMEDIATION_INSURANCE], 'remediation_insurance_certificate.txt', { type: 'text/plain' });
      const f2 = new File([DEMO_REMEDIATION_DPA], 'remediation_data_processing_agreement.txt', { type: 'text/plain' });
      const f3 = new File([DEMO_REMEDIATION_PROFILE], 'remediation_company_profile_corrected.txt', { type: 'text/plain' });

      await api.uploadDocuments(projectId, null, [f1, f2, f3], true);
      setShowUploadModal(false);
      await handleTriggerVerification();
    } catch (err) {
      console.error('Failed to upload demo remediation:', err);
      setErrorBanner('Failed to upload demo evidence: ' + (err.response?.data?.error?.message || err.message || err));
    } finally {
      setUploadingRemediation(false);
    }
  };

  const handleCustomUploadRemediation = async (e) => {
    e.preventDefault();
    if (remediationFiles.length === 0) return;

    setUploadingRemediation(true);
    setErrorBanner(null);
    try {
      await api.uploadDocuments(projectId, null, remediationFiles, true);
      setShowUploadModal(false);
      setRemediationFiles([]);
      await handleTriggerVerification();
    } catch (err) {
      console.error('Failed to upload remediation files:', err);
      setErrorBanner('Upload failed: ' + (err.response?.data?.error?.message || err.message || err));
    } finally {
      setUploadingRemediation(false);
    }
  };

  const handleTriggerVerification = async () => {
    setVerifying(true);
    setErrorBanner(null);
    try {
      await api.startVerification(projectId);
      setProject(prev => ({ ...prev, status: 'ANALYZING' }));
      setActiveTab('activity');
    } catch (err) {
      console.error('Failed to start verification:', err);
      setErrorBanner('Verification failed to start: ' + (err.response?.data?.error?.message || err.message || err));
    } finally {
      setVerifying(false);
    }
  };

  const handleRetryAnalysis = async () => {
    setVerifying(true);
    setErrorBanner(null);
    try {
      await api.startAnalysis(projectId);
      setProject(prev => ({ ...prev, status: 'ANALYZING' }));
      setActiveTab('activity');
    } catch (err) {
      console.error('Failed to retry analysis:', err);
      setErrorBanner('Analysis failed to start: ' + (err.response?.data?.error?.message || err.message || err));
    } finally {
      setVerifying(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen cf-app-bg text-slate-900 flex flex-col">
        <Navbar projectRole={projectRole} />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
        </div>
      </div>
    );
  }

  const score = results?.project?.compliance_score ?? project?.compliance_score ?? 0;
  const overallStatus = results?.project?.overall_status ?? project?.overall_status ?? 'ACTION_REQUIRED';
  const matches = results?.matches || [];
  const requirements = results?.requirements || [];
  const tasks = results?.tasks || [];
  const isReady = overallStatus === 'READY' || score === 100;

  const satisfiedCount = matches.filter(m => m.status === 'SATISFIED').length;
  const missingCount = matches.filter(m => m.status === 'MISSING').length;
  const conflictCount = matches.filter(m => m.status === 'CONFLICT').length;

  const canManage = projectRole === 'ADMIN';
  const canUpload = projectRole === 'ADMIN' || projectRole === 'AUDITOR' || projectRole === 'REVIEWER';

  const tabs = [
    { id: 'activity', label: 'Agent Workspace', icon: Sparkles },
    { id: 'results', label: `Compliance Results (${Math.round(score)}%)`, icon: CheckCircle2 },
    { id: 'remediation', label: `Remediation Plan (${tasks.length})`, icon: AlertTriangle },
    { id: 'history', label: 'Verification History', icon: History },
    { id: 'documents', label: 'Document & Evidence Library', icon: BookOpen },
    { id: 'audit', label: 'Audit Activity Log', icon: Clock },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'approval', label: 'Approval', icon: ShieldCheck },
  ];
  const isAnalyzingNow = agentStatus === 'running' || project?.status === 'ANALYZING';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <Navbar projectRole={projectRole} />

      {showMembersModal && (
        <ProjectMembersModal projectId={projectId} onClose={() => setShowMembersModal(false)} />
      )}

      {showFrameworkModal && (
        <FrameworkModal
          projectId={projectId}
          isOpen={showFrameworkModal}
          onClose={() => setShowFrameworkModal(false)}
          onFrameworkApplied={() => loadProjectData()}
        />
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Workspace Header Card */}
        <div className="bg-canvas-card border border-canvas-border rounded-2xl shadow-card overflow-hidden">
          <div className="p-5 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5 min-w-0">
              <button
                onClick={() => navigate('/dashboard')}
                className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
                title="Back to Dashboard"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center space-x-2.5 flex-wrap gap-y-1">
                  <h1 className="text-lg sm:text-xl font-display font-bold text-slate-900 truncate">
                    {project?.name || 'Compliance Check'}
                  </h1>
                  <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600">
                    {projectId.slice(0, 8)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Created {new Date(project?.created_at).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Action CTAs */}
            <div className="flex items-center flex-wrap gap-2.5 shrink-0">
              <button
                onClick={() => setShowFrameworkModal(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm transition-all flex items-center space-x-2 whitespace-nowrap"
                title="Manage & Import Custom Compliance Frameworks"
              >
                <Layers className="w-3.5 h-3.5 text-brand-600" />
                <span>Frameworks</span>
              </button>

              {canManage && (
                <button
                  onClick={() => setShowMembersModal(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm transition-all flex items-center space-x-2 whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <span>Members</span>
                </button>
              )}

              {!isReady && canUpload && (
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 transition-all flex items-center space-x-2 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Missing Evidence</span>
                </button>
              )}

              {isReady && (
                <div className="flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold whitespace-nowrap">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <span>PACKAGE READY TO SUBMIT</span>
                </div>
              )}
            </div>
          </div>

          {/* Sleek Single-Line Underline Tab Bar */}
          <div className="px-3 sm:px-5 border-t border-canvas-border/70 bg-canvas-soft/80 overflow-x-auto no-scrollbar">
            <div className="flex items-center justify-between gap-0.5 min-w-max">
              {tabs.map(({ id, label, icon: Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    className={`relative px-2 xl:px-2.5 py-2.5 text-[11px] xl:text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 border-b-2 transition-colors ${
                      isActive
                        ? 'border-brand-600 text-brand-700'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-brand-600' : 'text-slate-400'}`} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ERROR BANNER */}
        {(errorBanner || errorMessage || agentStatus === 'error' || project?.status === 'ERROR') && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in text-xs shadow-sm">
            <div className="flex items-start sm:items-center space-x-3 text-red-700">
              <div className="w-8 h-8 rounded-lg bg-red-100 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <div>
                <h4 className="font-bold text-red-900">Execution / Action Error</h4>
                <p className="text-red-700 mt-0.5">{errorBanner || errorMessage || 'Agent execution encountered an issue. You can retry or inspect the live logs below.'}</p>
              </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                onClick={() => (requirements.length === 0 ? handleRetryAnalysis() : handleTriggerVerification())}
                disabled={verifying}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors"
              >
                {verifying ? 'Retrying...' : 'Retry'}
              </button>
              <button
                onClick={() => setErrorBanner(null)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-medium text-xs transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: AGENT ACTIVITY WORKSPACE */}
        {activeTab === 'activity' && (
          <div className="space-y-5">
            <AgentActivity
              events={events}
              isLive={isLive}
              currentTool={currentTool}
              agentStatus={agentStatus}
            />

            {agentStatus === 'completed' && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 shadow-sm">
                <div className="flex items-center space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <h4 className="text-sm font-display font-bold text-emerald-950">Agent Execution Completed</h4>
                    <p className="text-xs text-emerald-800">Full analysis result: {score}% — {overallStatus}</p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('results')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-sm shrink-0"
                >
                  View Results
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: COMPLIANCE RESULTS */}
        {activeTab === 'results' && (
          <div className="space-y-5">
            <ComplianceScore
              score={score}
              overallStatus={overallStatus}
              satisfiedCount={satisfiedCount}
              totalCount={requirements.length}
              missingCount={missingCount}
              conflictCount={conflictCount}
              aiScore={results?.ai_compliance_score}
              adjustedScore={results?.auditor_adjusted_score}
              hasOverrides={results?.has_auditor_overrides}
            />

            <RequirementsList
              matches={matches}
              requirements={requirements}
              overrides={results?.auditor_overrides || []}
              projectId={projectId}
              onOverrideUpdated={loadProjectData}
              isAnalyzing={isAnalyzingNow}
            />
          </div>
        )}

        {/* TAB 3: REMEDIATION PLAN */}
        {activeTab === 'remediation' && (
          <RemediationList
            tasks={tasks}
            projectId={projectId}
            requirements={results?.requirements || []}
            members={projectMembers}
            isAnalyzing={isAnalyzingNow}
          />
        )}

        {/* TAB 4: VERIFICATION HISTORY & DELTAS */}
        {activeTab === 'history' && (
          <VerificationHistory projectId={projectId} />
        )}

        {/* TAB 5: DOCUMENT & EVIDENCE LIBRARY */}
        {activeTab === 'documents' && (
          <DocumentViewer projectId={projectId} />
        )}

        {/* TAB 6: AUDIT ACTIVITY LOG */}
        {activeTab === 'audit' && (
          <AuditTimeline
            projectId={projectId}
            onNavigateTab={setActiveTab}
          />
        )}

        {/* TAB 7: ANALYTICS */}
        {activeTab === 'analytics' && (
          <AnalyticsDashboard projectId={projectId} />
        )}

        {/* TAB 8: APPROVAL WORKFLOW */}
        {activeTab === 'approval' && (
          <ApprovalPanel
            projectId={projectId}
            projectRole={projectRole}
            currentUser={user}
          />
        )}

        {/* REMEDIATION UPLOAD MODAL */}
        {showUploadModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-lg w-full space-y-5 shadow-elevated animate-fade-in">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand-50 border border-brand-200/80 flex items-center justify-center">
                    <Upload className="w-4 h-4 text-brand-600" />
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900">Upload Remediation Evidence</h3>
                </div>
                <button
                  onClick={() => setShowUploadModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 text-sm transition-colors"
                >
                  ✕
                </button>
              </div>

              <div className="p-4 rounded-xl bg-brand-50/70 border border-brand-200 space-y-3">
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-brand-600" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-brand-800">NovaTech Demo 1-Click Fix</h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Instantly upload the missing Insurance Cert + signed DPA + corrected Company Profile to trigger re-verification.
                </p>
                <button
                  onClick={handleLoadDemoRemediation}
                  disabled={uploadingRemediation || verifying}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
                >
                  {uploadingRemediation || verifying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <span>Auto-Upload Demo Fix & Re-Verify (100% READY)</span>
                  )}
                </button>
              </div>

              <form onSubmit={handleCustomUploadRemediation} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Select Corrected Documents
                  </label>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.txt,.docx"
                    onChange={(e) => setRemediationFiles(Array.from(e.target.files))}
                    className="w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-end space-x-2.5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={remediationFiles.length === 0 || uploadingRemediation}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 shadow-sm flex items-center space-x-2"
                  >
                    {uploadingRemediation ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <span>Upload & Run Verification</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const DEMO_REMEDIATION_INSURANCE = `CERTIFICATE OF LIABILITY INSURANCE
Certificate Number: CLI-2025-NTS-00441
INSURED: NovaTech Solutions Ltd., 42 Innovation Drive, Suite 800, Tech City, TC 10001
ADDITIONAL INSURED: NovaTech Solutions Ltd. named as additional insured.
COVERAGE: General Liability USD 2,000,000 per occurrence.
Expiration: December 31, 2025
Status: CURRENT & IN FORCE`;

const DEMO_REMEDIATION_DPA = `DATA PROCESSING AGREEMENT
Reference: DPA-NTS-NOVA-2025-001
DATA CONTROLLER: NovaTech Solutions Ltd., 42 Innovation Drive, Suite 800, Tech City, TC 10001
Governs processing of personal data in compliance with GDPR.
Signed by: Alexandra Chen, CEO
Date: February 1, 2025`;

const DEMO_REMEDIATION_PROFILE = `COMPANY PROFILE — CORRECTED VERSION
Company Name: NovaTech Solutions Ltd.
REGISTERED OFFICE ADDRESS: 42 Innovation Drive, Suite 800, Tech City, TC 10001
(Corrected address matches Suite 800 across all documents).
CLIENT REFERENCES (3 confirmed):
1. Meridian Financial Group (Sarah Thompson)
2. Atlas Healthcare Networks (Dr. Mark Osei)
3. Pinnacle Retail Corp (Lisa Harrington)`;
