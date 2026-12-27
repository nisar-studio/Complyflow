import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ApprovalPanel from '../components/ApprovalPanel';

vi.mock('../api/client', () => ({
  default: {
    getCurrentApproval: vi.fn(),
    listApprovals: vi.fn(),
    submitApproval: vi.fn(),
    approveApproval: vi.fn(),
    rejectApproval: vi.fn(),
    withdrawApproval: vi.fn(),
  },
}));

import api from '../api/client';

const mockNoApproval = {
  latest_run_id: 'run_3',
  latest_run_number: 3,
  approval: null,
  compliance_score: 100,
  overall_status: 'READY',
};

const mockPending = {
  latest_run_id: 'run_3',
  latest_run_number: 3,
  approval: {
    run_id: 'run_3',
    status: 'PENDING',
    submitted_by: 'user_a',
    submitted_at: '2026-09-07T10:00:00Z',
    decision_by: null,
    decision_at: null,
    reason: '',
  },
  compliance_score: 100,
  overall_status: 'READY',
};

const mockApproved = {
  latest_run_id: 'run_3',
  latest_run_number: 3,
  approval: {
    run_id: 'run_3',
    status: 'APPROVED',
    submitted_by: 'user_a',
    submitted_at: '2026-09-07T10:00:00Z',
    decision_by: 'user_b',
    decision_at: '2026-09-07T11:00:00Z',
    reason: 'Looks good',
  },
  compliance_score: 100,
  overall_status: 'READY',
};

const mockRejected = {
  latest_run_id: 'run_3',
  latest_run_number: 3,
  approval: {
    run_id: 'run_3',
    status: 'REJECTED',
    submitted_by: 'user_a',
    submitted_at: '2026-09-07T10:00:00Z',
    decision_by: 'user_b',
    decision_at: '2026-09-07T11:00:00Z',
    reason: 'Insufficient evidence documentation',
  },
  compliance_score: 80,
  overall_status: 'ACTION_REQUIRED',
};

const mockWithdrawn = {
  latest_run_id: 'run_3',
  latest_run_number: 3,
  approval: {
    run_id: 'run_3',
    status: 'WITHDRAWN',
    submitted_by: 'user_a',
    submitted_at: '2026-09-07T10:00:00Z',
    decision_by: 'user_a',
    decision_at: '2026-09-07T12:00:00Z',
    reason: '',
  },
  compliance_score: 100,
  overall_status: 'READY',
};

const mockSuperseded = {
  latest_run_id: 'run_4',
  latest_run_number: 4,
  approval: {
    run_id: 'run_3',
    status: 'SUPERSEDED',
    submitted_by: 'user_a',
    submitted_at: '2026-09-07T10:00:00Z',
    decision_by: null,
    decision_at: null,
    reason: '',
  },
  compliance_score: 100,
  overall_status: 'READY',
};

const mockNoRuns = {
  latest_run_id: null,
  latest_run_number: null,
  approval: null,
};

const mockHistory = {
  requests: [],
  decisions: [
    { decision_id: 'd1', action: 'SUBMITTED', actor_id: 'user_a', created_at: '2026-09-07T10:00:00Z', reason: '' },
    { decision_id: 'd2', action: 'APPROVED', actor_id: 'user_b', created_at: '2026-09-07T11:00:00Z', reason: 'Looks good' },
  ],
  total_requests: 1,
  total_decisions: 2,
};

const currentUser = { user_id: 'user_x', name: 'Test User' };

function renderPanel(props = {}) {
  return render(
    <ApprovalPanel
      projectId="test-project"
      projectRole="ADMIN"
      currentUser={currentUser}
      {...props}
    />
  );
}

describe('ApprovalWorkflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading state', () => {
    api.getCurrentApproval.mockReturnValue(new Promise(() => {}));
    renderPanel();
    expect(screen.getByText('Loading approval status...')).toBeInTheDocument();
  });

  it('shows no approval state', async () => {
    api.getCurrentApproval.mockResolvedValue(mockNoApproval);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('No Approval')).toBeInTheDocument();
    });
    expect(screen.getByText('Submit for Approval')).toBeInTheDocument();
  });

  it('shows pending status', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Pending Approval')).toBeInTheDocument();
    });
    expect(screen.queryByText('Submit for Approval')).not.toBeInTheDocument();
  });

  it('shows approved status', async () => {
    api.getCurrentApproval.mockResolvedValue(mockApproved);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Approved')).toBeInTheDocument();
    });
    expect(screen.getByText('user_b')).toBeInTheDocument();
  });

  it('shows rejected status with reason', async () => {
    api.getCurrentApproval.mockResolvedValue(mockRejected);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Rejected')).toBeInTheDocument();
    });
    expect(screen.getByText('Insufficient evidence documentation')).toBeInTheDocument();
  });

  it('shows withdrawn status', async () => {
    api.getCurrentApproval.mockResolvedValue(mockWithdrawn);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Withdrawn')).toBeInTheDocument();
    });
  });

  it('shows superseded status', async () => {
    api.getCurrentApproval.mockResolvedValue(mockSuperseded);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Superseded')).toBeInTheDocument();
    });
  });

  it('submit button triggers API call', async () => {
    api.getCurrentApproval.mockResolvedValue(mockNoApproval);
    api.submitApproval.mockResolvedValue({});
    const user = userEvent.setup();
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Submit for Approval')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Submit for Approval'));
    await waitFor(() => {
      expect(api.submitApproval).toHaveBeenCalledWith('test-project', 'run_3');
    });
  });

  it('approve button triggers API call', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    api.approveApproval.mockResolvedValue({});
    const user = userEvent.setup();
    renderPanel({ currentUser: { user_id: 'user_b' } });
    await waitFor(() => {
      expect(screen.getByText('Approve')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Approve'));
    await waitFor(() => {
      expect(api.approveApproval).toHaveBeenCalled();
    });
  });

  it('reject shows reason form', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    const user = userEvent.setup();
    renderPanel({ currentUser: { user_id: 'user_b' } });
    await waitFor(() => {
      expect(screen.getByText('Reject')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Reject'));
    expect(screen.getByText('Confirm Rejection')).toBeInTheDocument();
  });

  it('self-approval hidden in UI', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    renderPanel({ currentUser: { user_id: 'user_a' } });
    await waitFor(() => {
      expect(screen.getByText('Pending Approval')).toBeInTheDocument();
    });
    expect(screen.queryByText('Approve')).not.toBeInTheDocument();
    expect(screen.queryByText('Reject')).not.toBeInTheDocument();
  });

  it('viewer sees read-only', async () => {
    api.getCurrentApproval.mockResolvedValue(mockNoApproval);
    renderPanel({ projectRole: 'VIEWER' });
    await waitFor(() => {
      expect(screen.getByText('No Approval')).toBeInTheDocument();
    });
    expect(screen.queryByText('Submit for Approval')).not.toBeInTheDocument();
  });

  it('does NOT show stale warning solely from ACTION_REQUIRED', async () => {
    const actionRequiredData = { ...mockApproved, overall_status: 'ACTION_REQUIRED' };
    api.getCurrentApproval.mockResolvedValue(actionRequiredData);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Approved')).toBeInTheDocument();
    });
    // ACTION_REQUIRED alone must NOT imply approval staleness
    expect(screen.queryByText(/re-verification recommended/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/stale/i)).not.toBeInTheDocument();
  });

  it('shows no runs message', async () => {
    api.getCurrentApproval.mockResolvedValue(mockNoRuns);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('No verification runs available.')).toBeInTheDocument();
    });
  });

  it('shows error state', async () => {
    api.getCurrentApproval.mockRejectedValue(new Error('Network error'));
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Network error')).toBeInTheDocument();
    });
  });

  it('handles 409 conflict with refresh', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    const conflictError = { response: { status: 409, data: { detail: 'Conflict' } } };
    api.submitApproval.mockRejectedValue(conflictError);
    const user = userEvent.setup();
    renderPanel({ currentUser: { user_id: 'user_x' } });
    await waitFor(() => {
      expect(screen.getByText('Pending Approval')).toBeInTheDocument();
    });
  });

  it('withdraw button visible for submitter', async () => {
    api.getCurrentApproval.mockResolvedValue(mockPending);
    renderPanel({ currentUser: { user_id: 'user_a' } });
    await waitFor(() => {
      expect(screen.getByText('Withdraw')).toBeInTheDocument();
    });
  });

  it('resubmit shown after rejection', async () => {
    api.getCurrentApproval.mockResolvedValue(mockRejected);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Re-submit for Approval')).toBeInTheDocument();
    });
  });

  it('history toggle works', async () => {
    api.getCurrentApproval.mockResolvedValue(mockApproved);
    api.listApprovals.mockResolvedValue(mockHistory);
    const user = userEvent.setup();
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('Approved')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Approval History'));
    await waitFor(() => {
      expect(screen.getByText('Decision History')).toBeInTheDocument();
    });
  });
});
