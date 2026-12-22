import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ToastContainer } from 'react-toastify';
import ApprovalWorkflow, { UNDO_MS, platformFor } from './ApprovalWorkflow';
import api from '../../services/ApprovalApi';
import { clearSharedRequests } from '../../services/approvalInbox';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn() }));
jest.mock('../components/SupervisorEdit', () => ({
  SupervisorEditModal: () => null,
  useStoredFile: () => ({ url: null, loading: false, error: null }),
  // eslint-disable-next-line react/prop-types
  ReplaceFileButton: ({ label, hasFile }) => <button type="button" title={`${hasFile ? 'Replace' : 'Upload'} ${label}`}>{hasFile ? 'Edit' : 'Upload'}</button>,
}));

const purchase = { key: 'purchase', label: 'Purchases' };
const miner = { key: 'miner', label: 'Miners' };
const production = { key: 'production', label: 'Production' };
const companies = [
  { id: 'c1', name: 'COMICVDE', modules: [purchase, miner] },
  { id: 'c2', name: 'BASEMIN', modules: [production, { key: 'export_documents', label: 'Export Documents' }] },
  { id: 'c3', name: 'NO MODULES SARL', modules: [] },
  { id: 'c4', name: 'EXPORTER SARL', modules: [{ key: 'export', label: 'Export' }] },
];
const at = new Date(Date.now() - 2 * 86400000).toISOString();
const basePending = [
  { module: 'purchase', moduleLabel: 'Purchases', record_id: 'P-1', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at, submitted_by_name: 'Agent One' },
  { module: 'miner', moduleLabel: 'Miners', record_id: 'M-1', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at, submission_cycle: 2 },
  { module: 'production', moduleLabel: 'Production', record_id: 'PR-1', company_id: 'c2', company_name: 'BASEMIN', submitted_at: at },
  { module: 'export', moduleLabel: 'Export', record_id: 'E-1', company_id: 'c4', company_name: 'EXPORTER SARL', submitted_at: at },
  // Not shown: a company missing from Email Configuration, and a module not assigned to COMICVDE.
  { module: 'purchase', moduleLabel: 'Purchases', record_id: 'P-9', company_id: 'c9', company_name: 'UNLISTED', submitted_at: at },
  { module: 'production', moduleLabel: 'Production', record_id: 'PR-9', company_id: 'c1', company_name: 'COMICVDE', submitted_at: at },
];
const approval = {
  moduleKey: 'purchase', workflow: { status: 'Pending Approval' }, history: [], permissions: { canReview: true, canSupervisorEdit: true },
  record: { ID: 'P-1', 'Mine/Concession Name': 'MRM-17', Weight: '320', Internal: 'hidden' },
  displayRecord: { ID: 'P-1', 'Mine/Concession Name': 'Rubaya Concession', Weight: '320', Internal: 'hidden' },
};
const exportReview = {
  overall: 'Pending Approval', canReview: true, history: [],
  items: [
    { key: 'data', label: 'Export data', status: 'Pending Approval', required: false, version: 'v-data:1' },
    { key: 'tagList', label: 'Tag list', status: 'Approved', required: true, version: 'v-tag:1' },
    { key: 'c2', label: 'C2 Form', status: 'Pending Approval', required: false, version: 'v-c2:1' },
    { key: 'telex', label: 'Telex', status: 'Not Uploaded', required: true, version: 'v-telex:1' },
    { key: 'note', label: 'Note', status: 'Not Uploaded', required: false, version: 'v-note:1' },
  ],
};
const editForm = { fields: [{ name: 'Mine/Concession Name', value: 'MRM-17' }, { name: 'Weight', value: '320' }], files: [{ name: 'Picture', kind: 'image', value: '', stored: false }] };

// A small stand-in for the server: counts per company and module, and pages of 5 records.
let pending = [];
const decide = (module, recordId) => { pending = pending.filter((r) => !(r.module === module && r.record_id === recordId)); };
const summary = () => {
  const groups = new Map();
  pending.forEach((r) => {
    const key = `${r.module}::${r.company_id}`;
    const g = groups.get(key) || { module: r.module, company_id: r.company_id, pending: 0, overdue: 0 };
    g.pending += 1;
    groups.set(key, g);
  });
  return [...groups.values()];
};
const pageOf = ({ company, module, page = 1, pageSize = 5, search = '' }) => {
  const all = pending.filter((r) => r.company_id === company && r.module === module && (!search || r.record_id.toLowerCase().includes(search.toLowerCase())));
  const pages = Math.max(Math.ceil(all.length / pageSize), 1);
  const current = Math.min(page, pages);
  return { success: true, approvals: all.slice((current - 1) * pageSize, current * pageSize), total: all.length, page: current, pageSize, pages };
};
const pendingPageCalls = () => api.get.mock.calls.filter(([path]) => path.endsWith('/pending')).map(([, options]) => options.params);

const mockApi = ({ companiesFail = false } = {}) => api.get.mockImplementation(async (path, options = {}) => {
  if (path === 'approval-workflow/companies') return companiesFail ? Promise.reject(new Error('down')) : { data: { platform: '3ts', companies } };
  if (path.startsWith('export-review/')) return { data: exportReview };
  if (path.endsWith('/pending/summary')) return { data: { groups: summary() } };
  if (path.endsWith('/pending')) return { data: pageOf(options.params) };
  if (path.endsWith('/mine')) return { data: { submissions: [] } };
  if (path.endsWith('/edit-form')) return { data: { form: editForm } };
  return { data: { approval } };
});

const renderPage = async () => {
  render(<><ApprovalWorkflow country="DRC" /><ToastContainer /></>);
  await screen.findByText(/Pending by company and module|Could not load the companies/);
};
const tabNames = () => screen.getAllByRole('tab', { name: /Purchases|Miners|Production|All/ }).map((t) => t.textContent);
const chooseCompany = async (id, firstRef) => {
  fireEvent.change(screen.getByLabelText('Company'), { target: { value: id } });
  if (firstRef) await screen.findByRole('button', { name: firstRef });
};

beforeEach(() => {
  jest.clearAllMocks();
  clearSharedRequests();
  pending = basePending.map((r) => ({ ...r }));
  api.patch.mockImplementation(async (path, body) => {
    const [, , module, recordId] = path.split('/');
    decide(module, decodeURIComponent(recordId));
    return { data: { workflow: { status: body.decision === 'reject' ? 'Not Approved' : 'Approved' }, notification: { sent: true } } };
  });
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
  expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All companies (overview)', 'COMICVDE (2 pending)', 'BASEMIN (1 pending)', 'EXPORTER SARL (1 pending)']);
  expect(screen.queryByText(/not set up in Email Configuration/)).toBeNull();
  expect(screen.queryByText(/Companies and modules come from Email Configuration/)).toBeNull();

  // The overview loads only the counts; no records yet.
  expect(pendingPageCalls()).toEqual([]);

  await chooseCompany('c1', 'P-1');
  expect(tabNames()).toEqual(['Purchases 1', 'Miners 1']);
  expect(pendingPageCalls()).toEqual([{ company: 'c1', module: 'purchase', page: 1, pageSize: 5, search: undefined }]);
  expect(screen.queryByRole('button', { name: 'M-1' })).toBeNull();

  fireEvent.click(screen.getByRole('tab', { name: 'Miners 1' }));
  await screen.findByRole('button', { name: 'M-1' });
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
  expect(screen.getByText('Resubmitted')).toBeTruthy();

  await chooseCompany('c2', 'PR-1');
  expect(tabNames()).toEqual(['Production 1']);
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
  await chooseCompany('c1', 'P-1');
  fireEvent.click(screen.getByRole('button', { name: 'P-1' }));
  const panel = await screen.findByRole('complementary', { name: 'Record review' });
  await within(panel).findByText('Rubaya Concession');
  expect(within(panel).getByText('Weight')).toBeTruthy();
  expect(within(panel).queryByText('Internal')).toBeNull();
  expect(within(panel).getByText('Picture')).toBeTruthy();
  expect(within(panel).getByText('Not uploaded')).toBeTruthy();
});

test('disapproving needs a reason; the dialog closes at once and the decision is sent after the undo window', async () => {
  jest.useFakeTimers();
  try {
    mockApi();
    await renderPage();
    await chooseCompany('c1', 'P-1');
    fireEvent.click(screen.getByRole('button', { name: 'Disapprove P-1' }));
    const confirm = await screen.findByRole('button', { name: 'Disapprove and notify' });
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '+ Photo unclear' }));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Disapprove and notify' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
    expect(api.patch).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).toHaveBeenCalledWith('approval-workflow/3ts/purchase/P-1/decision', { decision: 'reject', reason: 'Photo unclear.' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Purchases 0' })).toBeTruthy());
  } finally { jest.useRealTimers(); }
});

test('undo cancels a disapproval', async () => {
  jest.useFakeTimers();
  try {
    mockApi();
    await renderPage();
    await chooseCompany('c1', 'P-1');
    fireEvent.click(screen.getByRole('button', { name: 'Disapprove P-1' }));
    fireEvent.click(await screen.findByRole('button', { name: '+ Photo unclear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disapprove and notify' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'P-1' })).toBeTruthy();
  } finally { jest.useRealTimers(); }
});

test('approve waits for the undo window, and undo cancels it', async () => {
  jest.useFakeTimers();
  try {
    mockApi();
    await renderPage();
    await chooseCompany('c1', 'P-1');

    fireEvent.click(screen.getByRole('button', { name: 'Approve P-1' }));
    expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'P-1' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve P-1' }));
    await act(async () => { jest.advanceTimersByTime(UNDO_MS + 100); });
    expect(api.patch).toHaveBeenCalledWith('approval-workflow/3ts/purchase/P-1/decision', { decision: 'approve', reason: '' });
  } finally { jest.useRealTimers(); }
});

test('approving several records uses the bulk endpoint, which sends one summary email', async () => {
  pending.push({ ...basePending[0], record_id: 'P-2', submitted_by_name: 'Agent Two' });
  mockApi();
  api.post.mockImplementation(async () => {
    decide('purchase', 'P-1');
    return { data: { approved: 1, failed: 1, results: [
      { module: 'purchase', recordId: 'P-1', status: 'Approved' },
      { module: 'purchase', recordId: 'P-2', error: 'Users cannot approve or reject their own submissions', statusCode: 403 },
    ] } };
  });
  await renderPage();
  await chooseCompany('c1', 'P-1');
  fireEvent.click(screen.getByLabelText('Select all'));
  fireEvent.click(screen.getByRole('button', { name: 'Approve selected (2)' }));
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Approve all' })); });
  expect(api.post).toHaveBeenCalledWith('approval-workflow/3ts/decisions/bulk', { items: [{ module: 'purchase', recordId: 'P-1' }, { module: 'purchase', recordId: 'P-2' }] });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull());
  expect(screen.getByRole('button', { name: 'P-2' })).toBeTruthy();
  expect(await screen.findByText(/P-2: Users cannot approve/)).toBeTruthy();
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

test('records come 5 a page, with previous and next', async () => {
  for (let i = 2; i <= 7; i += 1) pending.push({ ...basePending[0], record_id: `P-${i}` });
  mockApi();
  await renderPage();
  await chooseCompany('c1', 'P-1');
  expect(screen.getByText('1–5 of 7')).toBeTruthy();
  expect(screen.getByText('Page 1 of 2')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'P-6' })).toBeNull();
  expect(screen.getByRole('button', { name: /Previous/ }).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: /Next/ }));
  await screen.findByRole('button', { name: 'P-6' });
  expect(screen.getByText('6–7 of 7')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
  expect(pendingPageCalls().pop()).toMatchObject({ company: 'c1', module: 'purchase', page: 2, pageSize: 5 });
});

test('my submissions load only when that tab is opened', async () => {
  mockApi();
  await renderPage();
  expect(api.get.mock.calls.some(([path]) => path.endsWith('/mine'))).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: /My submissions/ }));
  expect(await screen.findByText('No submissions found')).toBeTruthy();
  expect(api.get).toHaveBeenCalledWith('approval-workflow/3ts/mine');
});

test('an export is reviewed item by item on the Approvals page', async () => {
  mockApi();
  api.patch.mockImplementation(async (path, body) => ({ data: {
    ...exportReview, overall: 'Pending Approval',
    items: exportReview.items.map((item) => (item.key === body.item ? { ...item, status: 'Approved' } : item)),
  } }));
  await renderPage();
  await chooseCompany('c4', 'E-1');
  fireEvent.click(screen.getByRole('button', { name: 'Review export' }));

  const view = await screen.findByRole('region', { name: 'Export review' });
  await within(view).findByText('1 of 4 items approved');
  expect(within(view).getByText('Required documents not uploaded: Telex')).toBeTruthy();
  expect(within(view).getByText('Rubaya Concession')).toBeTruthy();
  // Missing documents are listed with Upload for a supervisor; Note (text, not a file) is not.
  expect(within(view).getAllByText('Missing')).toHaveLength(1);
  expect(within(view).getByTitle('Upload Telex')).toBeTruthy();
  expect(within(view).getByTitle('Replace C2 Form')).toBeTruthy();
  expect(within(view).queryByText('Note')).toBeNull();

  const approveButtons = within(view).getAllByRole('button', { name: /Approve/ });
  expect(approveButtons).toHaveLength(2);
  await act(async () => { fireEvent.click(approveButtons[1]); });
  expect(api.patch).toHaveBeenCalledWith('export-review/3ts/E-1', { item: 'c2', version: 'v-c2:1', decision: 'approve', reason: '' });
  expect(await within(view).findByText('2 of 4 items approved')).toBeTruthy();

  fireEvent.click(within(view).getByRole('button', { name: /Disapprove/ }));
  const confirm = within(view).getByRole('button', { name: 'Disapprove and notify' });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(within(view).getByRole('button', { name: 'Back to the list' }));
  expect(screen.queryByRole('region', { name: 'Export review' })).toBeNull();
  expect(screen.getByRole('button', { name: 'E-1' })).toBeTruthy();
});

test('Purchase and Production show the lot number as reference, without a Submitted by column', async () => {
  pending = pending.map((r) => (r.record_id === 'P-1' ? { ...r, reference: 'LOT-0042' } : r));
  mockApi();
  await renderPage();
  await chooseCompany('c1', 'LOT-0042');
  expect(screen.queryByRole('button', { name: 'P-1' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Submitted by' })).toBeNull();
  expect(screen.queryByText('Agent One')).toBeNull();
  expect(screen.getByRole('columnheader', { name: 'Submitted on' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'LOT-0042' }));
  const panel = await screen.findByRole('complementary', { name: 'Record review' });
  expect(within(panel).getByText('LOT-0042')).toBeTruthy();
  expect(within(panel).getByText('ID P-1')).toBeTruthy();
});

test('a link from a supervisor email opens the company, module tab and record', async () => {
  window.history.pushState({}, '', '/approval-workflow?company=c1&module=miner&record=M-1');
  try {
    mockApi();
    render(<><ApprovalWorkflow country="DRC" /><ToastContainer /></>);
    await screen.findByRole('button', { name: 'M-1' });
    expect(screen.getByRole('tab', { name: 'Miners 1' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByRole('complementary', { name: 'Record review' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('approval-workflow/3ts/miner/M-1');
    expect(window.location.search).toBe('');
  } finally { window.history.pushState({}, '', '/'); }
});

test('the Export Documents module has no tab, column or count on Approvals', async () => {
  pending.push({ module: 'export_documents', moduleLabel: 'Export Documents', record_id: 'ED-1', company_id: 'c2', company_name: 'BASEMIN', submitted_at: at });
  mockApi();
  await renderPage();
  expect(screen.queryByRole('columnheader', { name: 'Export Documents' })).toBeNull();
  expect(within(screen.getByLabelText('Company')).getByText('BASEMIN (1 pending)')).toBeTruthy();
  await chooseCompany('c2', 'PR-1');
  expect(tabNames()).toEqual(['Production 1']);
});

test('a loading skeleton shows until the companies and counts arrive', async () => {
  let finish;
  mockApi();
  const real = api.get.getMockImplementation();
  api.get.mockImplementation((path, options) => (path === 'approval-workflow/companies' ? new Promise((resolve) => { finish = resolve; }) : real(path, options)));
  const { container } = render(<ApprovalWorkflow country="DRC" />);
  expect(await screen.findByText('Loading the approvals…')).toBeInTheDocument();
  expect(container.querySelectorAll('.aw-skeleton-row').length).toBe(5);
  expect(container.querySelectorAll('.aw-stat-n .aw-bone').length).toBeGreaterThan(0);
  await act(async () => { finish({ data: { platform: '3ts', companies } }); });
  await screen.findByText('Pending by company and module');
  expect(screen.queryByText('Loading the approvals…')).toBeNull();
  expect(container.querySelectorAll('.aw-skeleton-row').length).toBe(0);
});
