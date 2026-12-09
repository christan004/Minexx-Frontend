import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ToastContainer } from 'react-toastify';
import ApprovalWorkflow, { UNDO_MS, platformFor } from './ApprovalWorkflow';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn() }));
jest.mock('../components/SupervisorEdit', () => ({ SupervisorEditModal: () => null, useStoredFile: () => ({ url: null, loading: false, error: null }) }));

const purchase = { key: 'purchase', label: 'Purchases' };
const miner = { key: 'miner', label: 'Miners' };
const production = { key: 'production', label: 'Production' };
const companies = [
  { id: 'c1', name: 'COMICVDE', modules: [purchase, miner] },
  { id: 'c2', name: 'BASEMIN', modules: [production] },
  { id: 'c3', name: 'NO MODULES SARL', modules: [] },
];
const at = new Date(Date.now() - 2 * 86400000).toISOString();
const pending = [
  { module: 'purchase', moduleLabel: 'Purchases', record_id: 'P-1', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at, submitted_by_name: 'Agent One' },
  { module: 'miner', moduleLabel: 'Miners', record_id: 'M-1', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at, submission_cycle: 2 },
  { module: 'production', moduleLabel: 'Production', record_id: 'PR-1', company_id: 'c2', company_name: 'BASEMIN', submitted_at: at },
  // Not shown: a company missing from Email Configuration, and a module not assigned to COMICVDE.
  { module: 'purchase', moduleLabel: 'Purchases', record_id: 'P-9', company_id: 'c9', company_name: 'UNLISTED', submitted_at: at },
  { module: 'production', moduleLabel: 'Production', record_id: 'PR-9', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at },
];
const approval = {
  moduleKey: 'purchase', workflow: { status: 'Pending Approval' }, history: [], permissions: { canReview: true, canSupervisorEdit: true },
  record: { ID: 'P-1', 'Mine/Concession Name': 'MRM-17', Weight: '320', Internal: 'hidden' },
  displayRecord: { ID: 'P-1', 'Mine/Concession Name': 'Rubaya Concession', Weight: '320', Internal: 'hidden' },
};
const editForm = { fields: [{ name: 'Mine/Concession Name', value: 'MRM-17' }, { name: 'Weight', value: '320' }], files: [{ name: 'Picture', kind: 'image', value: '', stored: false }] };

const mockApi = ({ companiesFail = false } = {}) => api.get.mockImplementation(async (path) => {
  if (path === 'approval-workflow/companies') return companiesFail ? Promise.reject(new Error('down')) : { data: { platform: '3ts', companies } };
  if (path.endsWith('/pending')) return { data: { approvals: pending } };
  if (path.endsWith('/mine')) return { data: { submissions: [] } };
  if (path.endsWith('/edit-form')) return { data: { form: editForm } };
  return { data: { approval } };
});

const renderPage = async () => {
  render(<><ApprovalWorkflow country="DRC" /><ToastContainer /></>);
  await screen.findByText(/Pending by company and module|Could not load the companies/);
};
const tabNames = () => screen.getAllByRole('tab', { name: /Purchases|Miners|Production|All/ }).map((t) => t.textContent);

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.setItem('_dash', '3ts');
  localStorage.setItem('_lang', 'en');
  localStorage.setItem('_authUsr', JSON.stringify({ type: 'regulator', roles: ['supervisor'] }));
});

test('platform follows the same country rule as Email Configuration', () => {
  expect(platformFor('DRC', 'gold')).toBe('3ts');
  expect(platformFor('Rwanda', 'gold')).toBe('3ts');
  expect(platformFor('France', 'gold')).toBe('gold');
  expect(platformFor('Togo', '3ts')).toBe('gold');
});

test('lists only Email Configuration companies, and the tabs follow the selected company', async () => {
  mockApi();
  await renderPage();
  expect(api.get).toHaveBeenCalledWith('approval-workflow/companies', { params: { country: 'DRC', dashboard: '3ts' } });

  const select = screen.getByLabelText('Company');
  expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All companies (overview)', 'COMICVDE (2 pending)', 'BASEMIN (1 pending)']);
  expect(screen.getByText(/2 pending records belong to a company or module not set up in Email Configuration/)).toBeTruthy();

  fireEvent.change(select, { target: { value: 'c1' } });
  expect(tabNames()).toEqual(['All 2', 'Purchases 1', 'Miners 1']);
  expect(screen.getByRole('button', { name: 'P-1' })).toBeTruthy();
  expect(screen.queryByText('PR-9')).toBeNull();
  expect(screen.getByText('Resubmitted')).toBeTruthy();

  fireEvent.click(screen.getByRole('tab', { name: 'Miners 1' }));
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
  expect(screen.getByRole('button', { name: 'M-1' })).toBeTruthy();

  fireEvent.change(select, { target: { value: 'c2' } });
  expect(tabNames()).toEqual(['All 1', 'Production 1']);
});

test('users without the supervisor role cannot use the page', async () => {
  localStorage.setItem('_authUsr', JSON.stringify({ type: 'minexx', roles: [] }));
  mockApi();
  render(<ApprovalWorkflow country="DRC" />);
  expect(await screen.findByText('Supervisor access required')).toBeTruthy();
  expect(api.get).not.toHaveBeenCalled();
});

test('the review panel shows the module table fields, with concession names', async () => {
  mockApi();
  await renderPage();
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'c1' } });
  fireEvent.click(screen.getByRole('button', { name: 'P-1' }));
  const panel = await screen.findByRole('complementary', { name: 'Record review' });
  await within(panel).findByText('Rubaya Concession');
  expect(within(panel).getByText('Weight')).toBeTruthy();
  expect(within(panel).queryByText('Internal')).toBeNull();
  expect(within(panel).getByText('Picture')).toBeTruthy();
  expect(within(panel).getByText('Not uploaded')).toBeTruthy();
});

test('disapproving needs a reason, which is sent with the decision', async () => {
  mockApi();
  api.patch.mockResolvedValue({ data: { workflow: { status: 'Not Approved' }, notification: { sent: true } } });
  await renderPage();
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'c1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Disapprove P-1' }));
  const confirm = await screen.findByRole('button', { name: 'Disapprove and notify' });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '+ Photo unclear' }));
  expect(confirm.disabled).toBe(false);
  await act(async () => { fireEvent.click(confirm); });
  expect(api.patch).toHaveBeenCalledWith('approval-workflow/3ts/purchase/P-1/decision', { decision: 'reject', reason: 'Photo unclear.' });
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
});

test('approve waits for the undo window, and undo cancels it', async () => {
  jest.useFakeTimers();
  try {
    mockApi();
    api.patch.mockResolvedValue({ data: { workflow: { status: 'Approved' }, notification: { sent: true } } });
    await renderPage();
    fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'c1' } });

    fireEvent.click(screen.getByRole('button', { name: 'Approve P-1' }));
    expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'P-1' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve M-1' }));
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).toHaveBeenCalledWith('approval-workflow/3ts/miner/M-1/decision', { decision: 'approve', reason: '' });
  } finally { jest.useRealTimers(); }
});

test('approving several records uses the bulk endpoint, which sends one summary email', async () => {
  mockApi();
  api.post.mockResolvedValue({ data: { approved: 1, failed: 1, results: [
    { module: 'purchase', recordId: 'P-1', status: 'Approved' },
    { module: 'miner', recordId: 'M-1', error: 'Users cannot approve or reject their own submissions', statusCode: 403 },
  ] } });
  await renderPage();
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: 'c1' } });
  fireEvent.click(screen.getByLabelText('Select all'));
  fireEvent.click(screen.getByRole('button', { name: 'Approve selected (2)' }));
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Approve all' })); });
  expect(api.post).toHaveBeenCalledWith('approval-workflow/3ts/decisions/bulk', { items: [{ module: 'purchase', recordId: 'P-1' }, { module: 'miner', recordId: 'M-1' }] });
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
  expect(screen.getByRole('button', { name: 'M-1' })).toBeTruthy();
  expect(await screen.findByText(/M-1: Users cannot approve/)).toBeTruthy();
});

test('the page is in French when French is chosen', async () => {
  localStorage.setItem('_lang', 'fr');
  mockApi();
  render(<ApprovalWorkflow country="DRC" />);
  expect(await screen.findByText('En attente par entreprise et par module')).toBeTruthy();
  expect(screen.getByText('À examiner')).toBeTruthy();
  expect(within(screen.getByLabelText('Entreprise')).getByText('COMICVDE (2 en attente)')).toBeTruthy();
});

test('an error loading the companies is shown, with a retry', async () => {
  mockApi({ companiesFail: true });
  await renderPage();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByText('Pending by company and module')).toBeNull();
});
