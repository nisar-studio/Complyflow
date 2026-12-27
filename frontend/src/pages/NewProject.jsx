import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, FileText, Sparkles, ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import Navbar from '../components/Navbar';
import api from '../api/client';

export default function NewProject() {
  const navigate = useNavigate();
  const [projectName, setProjectName] = useState('NovaTech Vendor Certification');
  const [reqFile, setReqFile] = useState(null);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleLoadDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const proj = await api.createProject('NovaTech Vendor Certification');
      const projectId = proj.project_id;

      const reqBlob = new Blob([DEMO_REQ_TEXT], { type: 'text/plain' });
      const reqDocFile = new File([reqBlob], 'requirements.txt');

      const evidenceBlobs = DEMO_EVIDENCE_FILES.map(f => {
        return new File([new Blob([f.content], { type: 'text/plain' })], f.name);
      });

      await api.uploadDocuments(projectId, reqDocFile, evidenceBlobs);
      await api.startAnalysis(projectId);
      navigate(`/projects/${projectId}`);
    } catch (err) {
      console.error('Failed to load demo:', err);
      setError(err.response?.data?.error?.message || err.response?.data?.detail || err.message || 'Failed to start demo project');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!projectName.trim()) {
      setError('Please enter a project name');
      return;
    }
    if (!reqFile) {
      setError('Please select a requirements document');
      return;
    }
    if (evidenceFiles.length === 0) {
      setError('Please select at least one supporting evidence document');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const proj = await api.createProject(projectName);
      const projectId = proj.project_id;
      await api.uploadDocuments(projectId, reqFile, evidenceFiles);
      await api.startAnalysis(projectId);
      navigate(`/projects/${projectId}`);
    } catch (err) {
      console.error('Failed to submit compliance check:', err);
      setError(err.response?.data?.error?.message || err.response?.data?.detail || err.message || 'Failed to start compliance check');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen cf-app-bg text-slate-900 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="space-y-6">
          <div>
            <span className="text-xs font-mono font-semibold text-brand-600 uppercase tracking-wider">New Compliance Analysis</span>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mt-1">Create Compliance Check</h1>
            <p className="text-sm text-slate-500 mt-1">Upload requirements document and supporting evidence files for autonomous AI agent analysis</p>
          </div>

          {/* Quick Demo Banner */}
          <div className="p-6 rounded-2xl bg-gradient-to-r from-brand-100/80 via-teal-50/90 to-emerald-50/70 border border-brand-300/70 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-card">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-brand-600" />
                <h3 className="text-base font-display font-bold text-slate-900">Sample Dataset: NovaTech Certification</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Instantly load 12 requirements & 8 supporting documents to walk through the 75% ACTION REQUIRED → 100% READY lifecycle.
              </p>
            </div>

            <button
              onClick={handleLoadDemo}
              disabled={loading}
              className="w-full sm:w-auto px-5 py-3 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 shrink-0 transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Load NovaTech Demo (1-Click)</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          {/* Custom Upload Form */}
          <form onSubmit={handleSubmit} className="bg-canvas-card border border-canvas-border rounded-2xl p-6 sm:p-7 space-y-6 shadow-card">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Project Name
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Vendor Certification Application"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 text-sm focus:bg-white focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                1. Requirements Document (PDF, TXT, DOCX)
              </label>
              <div className="relative border-2 border-dashed border-slate-200 hover:border-brand-400 hover:bg-brand-50/30 rounded-xl p-6 text-center transition-colors bg-slate-50/60">
                <input
                  type="file"
                  accept=".pdf,.txt,.docx"
                  onChange={(e) => setReqFile(e.target.files[0])}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {reqFile ? (
                  <div className="flex items-center justify-center space-x-2 text-emerald-700">
                    <FileText className="w-5 h-5" />
                    <span className="text-sm font-semibold">{reqFile.name}</span>
                    <span className="text-xs text-slate-500">({Math.round(reqFile.size / 1024)} KB)</span>
                  </div>
                ) : (
                  <div>
                    <Upload className="w-7 h-7 mx-auto text-brand-600 mb-2" />
                    <p className="text-sm font-medium text-slate-700">Drop requirements document here or click to browse</p>
                    <p className="text-xs text-slate-500 mt-1">Supports PDF, TXT, DOCX checklist documents</p>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                2. Supporting Evidence Documents (Multiple)
              </label>
              <div className="relative border-2 border-dashed border-slate-200 hover:border-brand-400 hover:bg-brand-50/30 rounded-xl p-6 text-center transition-colors bg-slate-50/60">
                <input
                  type="file"
                  multiple
                  accept=".pdf,.txt,.docx"
                  onChange={(e) => setEvidenceFiles(Array.from(e.target.files))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {evidenceFiles.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-emerald-700">
                      {evidenceFiles.length} evidence file(s) selected
                    </p>
                    <p className="text-xs text-slate-600">
                      {evidenceFiles.map(f => f.name).join(', ')}
                    </p>
                  </div>
                ) : (
                  <div>
                    <Upload className="w-7 h-7 mx-auto text-brand-600 mb-2" />
                    <p className="text-sm font-medium text-slate-700">Drop supporting certificates, policies, and forms here</p>
                    <p className="text-xs text-slate-500 mt-1">Select multiple files (PDF, TXT, DOCX)</p>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Launching ADK Agent...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5" />
                  <span>Start AI Compliance Check</span>
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

const DEMO_REQ_TEXT = `NovaTech Solutions Ltd. — Vendor Certification Requirements

REQ-001: Business Registration Certificate
Vendors must provide a valid business registration certificate issued by government authority.
Required evidence: Official business registration certificate (PDF/TXT)
Priority: HIGH

REQ-002: Tax Compliance Certificate
Vendors must provide a tax compliance certificate issued by tax authority dated within last 12 months.
Required evidence: Tax compliance certificate
Priority: HIGH

REQ-003: Company Address Confirmation
The vendor's registered company address as stated in ALL submitted documents must be consistent.
Required evidence: Consistent address across all submitted documents
Priority: MEDIUM

REQ-004: Financial Statement
Vendors must provide audited financial statements for the most recent fiscal year signed by auditor.
Required evidence: Audited financial statement
Priority: HIGH

REQ-005: Bank Reference Letter
Vendors must provide a bank reference letter confirming account in good standing.
Required evidence: Bank reference letter
Priority: MEDIUM

REQ-006: General Liability Insurance Certificate
Vendors must carry general liability insurance min USD 2,000,000 naming NovaTech as additional insured.
Required evidence: Current insurance certificate
Priority: CRITICAL

REQ-007: Data Processing Agreement
Vendors must execute a signed Data Processing Agreement (DPA).
Required evidence: Signed Data Processing Agreement
Priority: CRITICAL

REQ-008: Quality Management Manual
Vendors must provide evidence of a documented quality management process.
Required evidence: Quality manual or QA policy
Priority: MEDIUM

REQ-009: Organizational Chart
Vendors must provide an organizational chart showing reporting structure and NovaTech contact.
Required evidence: Organizational chart
Priority: LOW

REQ-010: Technical Specifications Document
Vendors must provide technical specifications describing service offering and SLA.
Required evidence: Technical specifications document
Priority: MEDIUM

REQ-011: Client Reference List
Vendors must provide a list of at least 3 client references.
Required evidence: Client reference list
Priority: LOW

REQ-012: Company Profile
Vendors must provide a company profile matching the registered address.
Required evidence: Company profile document
Priority: LOW`;

const DEMO_EVIDENCE_FILES = [
  { name: '01_business_registration.txt', content: 'CERTIFICATE OF BUSINESS REGISTRATION\nLegal Business Name: NovaTech Solutions Ltd.\nRegistration: NTS-2024-047821\nRegistered Address: 42 Innovation Drive, Suite 800, Tech City, TC 10001\nStatus: ACTIVE' },
  { name: '02_tax_certificate.txt', content: 'CERTIFICATE OF TAX COMPLIANCE\nTaxpayer Name: NovaTech Solutions Ltd.\nRegistered Address: 42 Innovation Drive, Suite 800, Tech City, TC 10001\nStatus: COMPLIANT\nIssue Date: February 1, 2025' },
  { name: '03_financial_statement.txt', content: 'AUDITED FINANCIAL STATEMENT FY2024\nCompany: NovaTech Solutions Ltd.\nAddress: 42 Innovation Drive, Suite 800, Tech City, TC 10001\nAuditor: Thornton & Associates CPA\nOpinion: Unqualified / Clean' },
  { name: '04_bank_reference.txt', content: 'BANK REFERENCE LETTER\nBank: Citywide Commercial Bank\nAccount Holder: NovaTech Solutions Ltd.\nAddress: 42 Innovation Drive, Suite 800, Tech City, TC 10001\nStatus: GOOD STANDING' },
  { name: '05_quality_manual.txt', content: 'QUALITY MANAGEMENT MANUAL QM-2025-001\nCompany: NovaTech Solutions Ltd.\nISO 9001:2015 Compliant QMS System\nApproved by COO' },
  { name: '06_org_chart.txt', content: 'ORGANIZATIONAL CHART\nNovaTech Solutions Ltd.\nCEO: Alexandra Chen\nCTO: Dr. Priya Sharma\nNovaTech Contact: David Okafor (d.okafor@novatech.example.com)' },
  { name: '07_technical_specs.txt', content: 'TECHNICAL SPECIFICATIONS DOCUMENT\nServices: Cloud Infrastructure Management, Software Dev, Cybersecurity\nSLA: 99.9% Uptime\nISO 27001 Certified' },
  { name: '08_company_profile.txt', content: 'COMPANY PROFILE\nCompany Name: NovaTech Solutions Ltd.\nREGISTERED OFFICE ADDRESS: 42 Innovation Drive, Suite 400, Tech City, TC 10001\nNote: Suite 400 address creates the intentional conflict against Suite 800.' },
];
