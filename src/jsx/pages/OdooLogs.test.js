import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import OdooLogs from './OdooLogs';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn() }));

const page = {
  logs: [
    { type: 'purchase', recordId: 'f225f2ff', lotNumber: 'ODOO/REH/PUR/002', companyName: 'Minexx Beni', status: 'failed', attempts: 1,
      errorCode: 'UNMAPPED_PAYMENT_METHOD', reason: 'An amount was paid but the Payment Method is empty.', errorMessage: 'no Payment Method',
      updatedAt: '2026-12-21T08:00:00Z', notification: { status: 'sent', at: '2026-12-21T08:01:00Z' } },
    { type: 'blending', recordId: 'b1', lotNumber: 'ODOO/BLEND/BEN/005', companyName: 'Minexx Beni', status: 'sent', attempts: 1,
      odooReference: 'BEN-C/MO/00001', sentAt: '2026-12-20T08:00:00Z' },
  ],
  total: 2, page: 1, pages: 1, summary: { total: 2, sent: 1, failed: 1, pending: 0, skipped: 0, notified: 1 }, companies: [{ id: 'ue73ud', name: 'Minexx Beni' }],
};

beforeEach(() => {
  jest.useRealTimers();
  localStorage.setItem('_authUsr', JSON.stringify({ roles: ['supervisor'] }));
  api.get.mockReset().mockResolvedValue({ data: page });
  api.post.mockReset().mockResolvedValue({ data: { queued: true } });
});

it('shows sent and failed Odoo submissions with the reason and the email status', async () => {
  render(<OdooLogs />);
  expect(await screen.findByText('ODOO/REH/PUR/002')).toBeInTheDocument();
  expect(screen.getByText('UNMAPPED_PAYMENT_METHOD')).toBeInTheDocument();
  expect(screen.getByText('BEN-C/MO/00001')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/odoo-sync/logs', { params: { page: 1, pageSize: 20 } });
});

it('retries a failed submission', async () => {
  render(<OdooLogs />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/odoo-sync/purchase/f225f2ff/retry'));
});

it('is closed to users without the supervisor role', () => {
  localStorage.setItem('_authUsr', JSON.stringify({ roles: [] }));
  render(<OdooLogs />);
  expect(screen.getByText('Supervisor access required')).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalled();
});

it('shows a loading skeleton until the logs arrive', async () => {
  let finish;
  api.get.mockReset().mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { container } = render(<OdooLogs />);
  expect(screen.getByText('Loading the Odoo logs…')).toBeInTheDocument();
  expect(container.querySelectorAll('.ol-skeleton-row')).toHaveLength(8);
  await waitFor(() => expect(api.get).toHaveBeenCalled());
  finish({ data: page });
  expect(await screen.findByText('ODOO/REH/PUR/002')).toBeInTheDocument();
  expect(container.querySelectorAll('.ol-skeleton-row')).toHaveLength(0);
  expect(screen.queryByText('Loading the Odoo logs…')).toBeNull();
});
