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

// Companies of Email Configuration that have at least one module assigned.
export const companiesFromCatalog = (data) => (data?.companies || [])
  .map((company) => ({
    id: String(company.id),
    name: company.name || String(company.id),
    modules: (company.modules || []).filter(Boolean).map((m) => ({ key: m.key, label: m.label || m.key })),
  }))
  .filter((company) => company.modules.length);

// Only records of a listed company, for a module assigned to that company, belong in the inbox.
export function inCatalog(pending, companies) {
  const byId = new Map(companies.map((c) => [c.id, c]));
  return pending.filter((row) => byId.get(String(row.company_id || ''))?.modules.some((m) => m.key === row.module));
}

export const loadCompanies = (country, dashboard) =>
  api.get('approval-workflow/companies', { params: { country, dashboard } }).then(({ data }) => companiesFromCatalog(data));

export const loadPending = (platform) => api.get(`approval-workflow/${platform}/pending`).then(({ data }) => data.approvals || []);

export async function loadPendingCount(country) {
  const dashboard = currentDashboard();
  const [pending, companies] = await Promise.all([loadPending(platformFor(country, dashboard)), loadCompanies(country, dashboard)]);
  return inCatalog(pending, companies).length;
}

export const notifyApprovalsChanged = () => window.dispatchEvent(new Event(APPROVALS_CHANGED));
