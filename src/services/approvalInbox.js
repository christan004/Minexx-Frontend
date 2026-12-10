// Shared by the Approvals page and the sidebar badge, so both count the same records.
import api from './ApprovalApi';

export const APPROVALS_CHANGED = 'minexx:approvals-changed';

// Same rule as the API's notificationCatalog.platformFor, so the list matches Email Configuration.
export function platformFor(country, dashboard) {
  const name = String(country || '').trim().replace(/^\.+|\.+$/g, '').trim().toLowerCase();
  if (name === 'france') return dashboard;
  return ['rwanda', 'drc'].includes(name) ? '3ts' : 'gold';
}

export const currentDashboard = () => (localStorage.getItem('_dash') === '3ts' ? '3ts' : 'gold');
export const keyOf = (row) => `${row.module}::${row.record_id}`;

// Modules not reviewed on the Approvals page: export documents are reviewed with their export.
export const HIDDEN_MODULES = new Set(['export_documents']);

// Companies of Email Configuration that have at least one module assigned.
export const companiesFromCatalog = (data) => (data?.companies || [])
  .map((company) => ({
    id: String(company.id),
    name: company.name || String(company.id),
    modules: (company.modules || []).filter((m) => m && !HIDDEN_MODULES.has(m.key)).map((m) => ({ key: m.key, label: m.label || m.key })),
  }))
  .filter((company) => company.modules.length);

// Only records (or summary groups) of a listed company, for a module assigned to that company, belong in the inbox.
export function inCatalog(pending, companies) {
  const byId = new Map(companies.map((c) => [c.id, c]));
  return pending.filter((row) => byId.get(String(row.company_id || ''))?.modules.some((m) => m.key === row.module));
}

// The page and the menu badge ask for the same data at the same time: one request serves both.
// keepMs keeps a successful answer for that long; failures are never kept.
const shared = new Map();
function once(key, request, keepMs = 0) {
  const hit = shared.get(key);
  if (hit && (!hit.done || hit.expires > Date.now())) return hit.promise;
  const entry = { done: false, expires: 0 };
  entry.promise = request().then((value) => {
    entry.done = true;
    entry.expires = Date.now() + keepMs;
    if (!keepMs && shared.get(key) === entry) shared.delete(key);
    return value;
  }, (error) => {
    if (shared.get(key) === entry) shared.delete(key);
    throw error;
  });
  shared.set(key, entry);
  return entry.promise;
}
export const clearSharedRequests = () => shared.clear();

export const loadCompanies = (country, dashboard) => once(`companies|${country}|${dashboard}`, () =>
  api.get('approval-workflow/companies', { params: { country, dashboard } }).then(({ data }) => companiesFromCatalog(data)), 60 * 1000);

export const PAGE_SIZE = 5;

// Pending counts per company and module ({module, company_id, pending, overdue}), without the records.
export const loadSummary = (platform) => once(`summary|${platform}`, () =>
  api.get(`approval-workflow/${platform}/pending/summary`).then(({ data }) => data.groups || []));

// One page of pending records for one company and module, oldest first.
export const loadPendingPage = (platform, { company, module, page = 1, search = '' }) =>
  api.get(`approval-workflow/${platform}/pending`, { params: { company, module, page, pageSize: PAGE_SIZE, search: search || undefined } })
    .then(({ data }) => ({ rows: data.approvals || [], total: data.total || 0, page: data.page || 1, pages: data.pages || 1 }));

export const sumPending = (groups) => groups.reduce((n, g) => n + (Number(g.pending) || 0), 0);

export async function loadPendingCount(country) {
  const dashboard = currentDashboard();
  const [groups, companies] = await Promise.all([loadSummary(platformFor(country, dashboard)), loadCompanies(country, dashboard)]);
  return sumPending(inCatalog(groups, companies));
}

export const notifyApprovalsChanged = () => window.dispatchEvent(new Event(APPROVALS_CHANGED));
