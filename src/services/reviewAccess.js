import api from './ApprovalApi';

const currentUser = () => {
  try { return JSON.parse(localStorage.getItem('_authUsr')); } catch (_) { return null; }
};

// Supervisors hold the "supervisor" role on their user record; no address is hard-coded.
export function isSupervisor(user = currentUser()) {
  const roles = [...(Array.isArray(user?.roles) ? user.roles : []), user?.role].filter(Boolean);
  return roles.some((role) => String(role).trim().toLowerCase() === 'supervisor');
}

// Historical name kept for existing callers.
export const isReviewOwner = isSupervisor;

export function mayReviewModule(moduleKey) {
  return !['assessment_report', 'incident', 'miner', 'purchase', 'export', 'export_documents', 'kyc_document', 'buy', 'production', 'bag', 'proc_bag', 'processing', 'blending', 'shareholder', 'beneficial_owner'].includes(moduleKey) || isSupervisor();
}

// Copies the user's current roles from the API, so a role granted after sign-in applies without signing in again.
export async function refreshUserRoles() {
  const user = currentUser();
  if (!user || !localStorage.getItem('_authTkn')) return;
  try {
    const { data } = await api.get('session/roles');
    if (!Array.isArray(data?.roles)) return;
    const latest = currentUser();
    if (latest && JSON.stringify(latest.roles || []) !== JSON.stringify(data.roles)) {
      localStorage.setItem('_authUsr', JSON.stringify({ ...latest, roles: data.roles }));
      window.dispatchEvent(new Event('minexx:roles-updated'));
    }
  } catch (_) { /* Keep the roles from sign-in when the API cannot be reached. */ }
}
