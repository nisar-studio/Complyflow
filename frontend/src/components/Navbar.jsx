import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, Plus, LayoutDashboard, LogOut, ChevronDown, User, Search, Loader2, FileText, CheckSquare, AlertTriangle, Activity } from 'lucide-react';
import NotificationBell from './NotificationBell';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

const ROLE_BADGE = {
  ADMIN:    { label: 'Admin',    cls: 'bg-brand-50 text-brand-700 border-brand-200' },
  AUDITOR:  { label: 'Auditor',  cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  REVIEWER: { label: 'Reviewer', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  VIEWER:   { label: 'Viewer',   cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export default function Navbar({ projectRole }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef(null);
  const searchDropdownRef = useRef(null);
  const searchTimerRef = useRef(null);
  const menuRef = useRef(null);

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  };

  const badge = projectRole ? ROLE_BADGE[projectRole] : null;

  const performSearch = useCallback(async (query) => {
    if (!query.trim() || query.trim().length < 2) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    try {
      const data = await api.search(query.trim());
      setSearchResults(data);
    } catch {
      setSearchResults({ query: query.trim(), total_results: 0, results: { projects: [], documents: [], requirements: [], tasks: [], issues: [], audit_events: [] } });
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => performSearch(val), 300);
  };

  useEffect(() => {
    const handler = (e) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchOpen(false);
        setSearchResults(null);
        setSearchQuery('');
        setMenuOpen(false);
        searchInputRef.current?.blur();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSearchFocus = () => {
    setSearchOpen(true);
    if (searchQuery.trim().length >= 2 && !searchResults) {
      performSearch(searchQuery);
    }
  };

  const handleResultClick = (projectId) => {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults(null);
    navigate(`/projects/${projectId}`);
  };

  const TYPE_ICONS = {
    project: LayoutDashboard,
    document: FileText,
    requirement: CheckSquare,
    task: AlertTriangle,
    issue: AlertTriangle,
    audit_event: Activity,
  };

  const TYPE_LABELS = {
    project: 'Projects',
    document: 'Documents',
    requirement: 'Requirements',
    task: 'Tasks',
    issue: 'Issues',
    audit_event: 'Audit',
  };

  const renderResults = () => {
    if (searchLoading) {
      return (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="w-4 h-4 text-brand-600 animate-spin mr-2" />
          <span className="text-xs text-slate-500">Searching...</span>
        </div>
      );
    }
    if (!searchResults || searchResults.total_results === 0) {
      return (
        <div className="py-6 text-center">
          <p className="text-xs text-slate-500">No results for "{searchResults?.query || searchQuery}"</p>
        </div>
      );
    }
    const groups = Object.entries(searchResults.results).filter(([, items]) => items.length > 0);
    return (
      <div className="max-h-80 overflow-y-auto">
        {groups.map(([key, items]) => {
          const Icon = TYPE_ICONS[key] || FileText;
          const label = TYPE_LABELS[key] || key;
          return (
            <div key={key} className="border-b border-slate-100 last:border-0">
              <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 bg-slate-50">
                {label} ({items.length})
              </div>
              {items.slice(0, 5).map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => handleResultClick(item.project_id)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5"
                >
                  <Icon className="w-3.5 h-3.5 text-brand-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 truncate">
                      {item.name || item.title || item.requirement_id || item.task_id || item.gap_id || item.event_id}
                    </div>
                    {item.project_name && key !== 'project' && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.project_name}
                      </div>
                    )}
                    {item.snippet && (
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">
                        {item.snippet}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-canvas-border bg-[#f1eee7]/82 backdrop-blur-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link to="/" className="flex items-center space-x-2.5 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-brand-600 flex items-center justify-center shadow-sm shadow-brand-600/25 group-hover:bg-brand-700 transition-colors">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-display font-bold text-slate-900 tracking-tight">
              ComplyFlow
            </span>
            <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-medium uppercase tracking-wider rounded-full bg-brand-100/70 text-brand-800 border border-brand-300/70">
              AI Audit
            </span>
          </div>
        </Link>

        {/* Right side */}
        <nav className="flex items-center space-x-1.5 sm:space-x-2.5">
          {user && (
            <Link
              to="/dashboard"
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive('/dashboard')
                  ? 'bg-canvas-card text-brand-800 border border-brand-300/70 shadow-sm'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-canvas-card/70 border border-transparent'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          )}

          {user && (
            <Link
              to="/projects/new"
              className="hidden sm:flex items-center space-x-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 transition-all whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Check</span>
            </Link>
          )}

          {user && <NotificationBell className="hidden sm:flex" />}

          {/* Global Search */}
          {user && (
            <div className="relative hidden md:block" ref={searchDropdownRef}>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  onFocus={handleSearchFocus}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
                      setSearchOpen(false);
                      setSearchResults(null);
                      setSearchQuery('');
                      searchInputRef.current?.blur();
                    }
                  }}
                  placeholder="Search across projects..."
                  className="w-48 lg:w-60 pl-8 pr-3 py-1.5 text-xs bg-canvas-soft/90 border border-canvas-border rounded-lg text-slate-900 placeholder-slate-500 focus:bg-canvas-card focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition"
                />
              </div>
              {searchOpen && (searchLoading || searchQuery.trim().length >= 2) && (
                <div className="absolute right-0 mt-2 w-80 lg:w-96 rounded-xl border border-slate-200 bg-white shadow-elevated overflow-hidden z-50">
                  {renderResults()}
                </div>
              )}
            </div>
          )}

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-lg border border-canvas-border bg-canvas-soft/90 hover:bg-canvas-card text-sm text-slate-700 transition shadow-sm"
              >
                <div className="w-6 h-6 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5 text-brand-700" />
                </div>
                <span className="hidden sm:inline max-w-[130px] truncate font-medium text-slate-800">{user.name}</span>
                {badge && (
                  <span className={`hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase rounded-full border ${badge.cls}`}>
                    {badge.label}
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white shadow-elevated overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                    <p className="text-sm font-semibold text-slate-900 truncate">{user.name}</p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/register"
                className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition"
              >
                Create account
              </Link>
              <Link
                to="/login"
                className="flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 transition-all"
              >
                Sign in
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
