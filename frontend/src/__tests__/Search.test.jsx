import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Navbar from '../components/Navbar';

vi.mock('../api/client', () => ({
  default: { search: vi.fn() },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { user_id: 'test-user', name: 'Test User', email: 'test@test.com' },
    logout: vi.fn(),
  }),
}));

vi.mock('../components/NotificationBell', () => ({
  default: () => <div data-testid="notification-bell" />,
}));

import api from '../api/client';

const mockResults = {
  query: 'insurance',
  total_results: 3,
  results: {
    projects: [{ type: 'project', project_id: 'p1', name: 'Insurance Compliance', score: 100, status: 'READY' }],
    documents: [{ type: 'document', project_id: 'p1', project_name: 'Insurance Compliance', doc_id: 'd1', name: 'insurance.pdf', role: 'evidence', score: 80 }],
    requirements: [{ type: 'requirement', project_id: 'p1', project_name: 'Insurance Compliance', requirement_id: 'R1', title: 'Insurance Coverage', score: 60 }],
    tasks: [],
    issues: [],
    audit_events: [],
  },
};

const emptyResults = {
  query: 'zzzz',
  total_results: 0,
  results: { projects: [], documents: [], requirements: [], tasks: [], issues: [], audit_events: [] },
};

function renderNavbar() {
  return render(<MemoryRouter><Navbar /></MemoryRouter>);
}

describe('Search', () => {
  beforeEach(() => { api.search.mockReset(); });

  it('renders search input', () => {
    renderNavbar();
    expect(screen.getByPlaceholderText('Search across projects...')).toBeInTheDocument();
  });

  it('focuses on / key', () => {
    renderNavbar();
    const input = screen.getByPlaceholderText('Search across projects...');
    fireEvent.keyDown(document, { key: '/' });
    expect(document.activeElement).toBe(input);
  });

  it('does not hijack / in other inputs', () => {
    renderNavbar();
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    fireEvent.keyDown(other, { key: '/' });
    expect(document.activeElement).toBe(other);
    document.body.removeChild(other);
  });

  it('calls search API after typing', async () => {
    api.search.mockResolvedValue(mockResults);
    renderNavbar();
    const input = screen.getByPlaceholderText('Search across projects...');
    await userEvent.type(input, 'insurance');
    await waitFor(() => { expect(api.search).toHaveBeenCalled(); }, { timeout: 2000 });
  });

  it('shows empty state', async () => {
    api.search.mockResolvedValue(emptyResults);
    renderNavbar();
    const input = screen.getByPlaceholderText('Search across projects...');
    await userEvent.type(input, 'zzzzz');
    await waitFor(() => { expect(screen.getByText(/No results/)).toBeInTheDocument(); }, { timeout: 2000 });
  });

  it('handles API error gracefully', async () => {
    api.search.mockRejectedValue(new Error('fail'));
    renderNavbar();
    const input = screen.getByPlaceholderText('Search across projects...');
    await userEvent.type(input, 'error');
    await waitFor(() => { expect(screen.getByText(/No results/)).toBeInTheDocument(); }, { timeout: 2000 });
  });

  it('has search icon styling', () => {
    renderNavbar();
    expect(screen.getByPlaceholderText('Search across projects...').className).toContain('pl-8');
  });
});
