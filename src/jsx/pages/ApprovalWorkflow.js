import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Form, Modal } from 'react-bootstrap';
import { toast } from 'react-toastify';
import api from '../../services/ApprovalApi';
import { isSupervisor, mayReviewModule } from '../../services/reviewAccess';
import { PAGE_SIZE, currentDashboard, inCatalog, keyOf, loadCompanies, loadPendingPage, loadSummary, notifyApprovalsChanged, platformFor, sumPending } from '../../services/approvalInbox';
import { showDecisionResult } from './SubmissionDecision';
import BusyLabel from '../components/BusyLabel';
import { SupervisorEditModal, useStoredFile } from '../components/SupervisorEdit';
import { tr } from './ApprovalTranslation';
import ExportApproval from './ExportApproval';
import './ApprovalWorkflow.css';

// Approvals inbox for supervisors: approve, disapprove or edit pending records in one place.
// Companies and their modules come from Email Configuration; module pages keep their own buttons.

export { platformFor };
export const UNDO_MS = 5000;
const HISTORY_LABELS = { submitted: 'Submitted', resubmitted: 'Resubmitted', approve: 'Approved', approved: 'Approved', reject: 'Disapproved', rejected: 'Disapproved', edited: 'Edited', supervisor_edited: 'Edited by supervisor', edited_after_approval: 'Changed after approval' };
const QUICK_REASONS = ['Photo unclear', 'Document missing', 'Weight does not match', 'Wrong mine or pit', 'Duplicate record'];
const DAY = 24 * 60 * 60 * 1000;
const EMPTY_PAGE = { rows: [], total: 0, page: 1, pages: 1 };

const daysWaiting = (at) => (at ? Math.max(0, Math.floor((Date.now() - new Date(at).getTime()) / DAY)) : 0);
const waitLabel = (days) => (days === 0 ? tr('Today') : days === 1 ? tr('1 day') : tr('{n} days', { n: days }));
const waitTone = (days) => (days >= 7 ? 'late' : days >= 3 ? 'slow' : 'fresh');
const whyPending = (row) => tr(Number(row.submission_cycle || 1) > 1 ? 'Resubmitted' : 'New');
// Purchase and Production records are known by their lot number; other records by their ID.
const refOf = (row) => row?.reference || row?.record_id;
const errorText = (error, fallback) => error?.response?.data?.message || tr(fallback);
const statusClass = (status) => String(status || '').toLowerCase().replace(/\s+/g, '-');
const shown = (value) => (value === null || value === undefined || value === '' || typeof value === 'object' ? null : String(value));

const Card = ({ title, subtitle, icon, children, className = '' }) => <section className={`card aw-card ${className}`}>
  {title && <div className="card-header aw-card-header"><div className="aw-head">{icon && <span className="aw-chip"><Icon path={icon} size={16} /></span>}<div><h4 className="card-title">{title}</h4>{subtitle && <p className="aw-muted mb-0 mt-1">{subtitle}</p>}</div></div></div>}
  {children}
</section>;

// Loading skeletons: grey shapes where the numbers, rows and fields will appear (same look as the
// Email Configuration and Odoo Logs pages). Screen readers hear the loading text instead.
const Bone = ({ w = '100%', h = '.85rem', className = '' }) => <span className={`aw-bone ${className}`} style={{ width: w, height: h }} />;
const SkeletonTable = ({ label, cols = 5, rows = 6, first = 'aw-check' }) => <div className="table-responsive" role="status" aria-busy="true">
  <span className="visually-hidden">{label}</span>
  <table className="table aw-table mb-0" aria-hidden="true">
    <thead><tr>{Array.from({ length: cols }, (_, c) => <th key={c} className={c === 0 && first ? first : ''}><Bone w={c === 0 && first ? '1rem' : '60%'} h=".7rem" /></th>)}</tr></thead>
    <tbody>{Array.from({ length: rows }, (_, r) => <tr key={r} className="aw-skeleton-row">{Array.from({ length: cols }, (_, c) => <td key={c} className={c === 0 && first ? first : ''}>
      <Bone w={c === 0 && first ? '1rem' : `${50 + ((r * 7 + c * 13) % 45)}%`} h={c === 0 && first ? '1rem' : '.85rem'} />
    </td>)}</tr>)}</tbody>
  </table>
</div>;
const PanelSkeleton = ({ label }) => <div role="status" aria-busy="true">
  <span className="visually-hidden">{label}</span>
  <div aria-hidden="true">
    <Bone w="7rem" h="1.4rem" className="aw-bone-pill mb-3" />
    {Array.from({ length: 7 }, (_, i) => <div key={i} className="mb-3"><Bone w="35%" h=".65rem" className="mb-1" /><Bone w={`${55 + ((i * 17) % 40)}%`} /></div>)}
    <div className="d-flex gap-2 mt-4"><Bone w="6rem" h="2.2rem" /><Bone w="7rem" h="2.2rem" /></div>
  </div>
</div>;

const Icon = ({ path, size = 18 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
const CHECK = 'M5 12l5 5L20 7';
const CROSS = 'M6 6l12 12M18 6L6 18';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4z';
const FILTER = 'M4 5h16l-6 8v5l-4 2v-7z';
const GRID = 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z';
const LIST = 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01';

const UndoToast = ({ text, onUndo }) => <div className="d-flex align-items-center justify-content-between gap-3">
  <span>{text}</span><button type="button" className="btn btn-sm btn-primary" onClick={onUndo}>{tr('Undo')}</button>
</div>;

export default function ApprovalWorkflow({ country = localStorage.getItem('_country') || 'DRC' }) {
  const dashboard = currentDashboard();
  const user = JSON.parse(localStorage.getItem('_authUsr') || '{}');
  const supervisor = isSupervisor(user);
  const platform = platformFor(country, dashboard);

  const [view, setView] = useState('review');
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState([]);
  const [pageData, setPageData] = useState(EMPTY_PAGE);
  const [pageNo, setPageNo] = useState(1);
  const [pageLoading, setPageLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [mine, setMine] = useState([]);
  const [mineLoaded, setMineLoaded] = useState(false);
  const [mineLoading, setMineLoading] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [companiesFailed, setCompaniesFailed] = useState(false);
  const [companyId, setCompanyId] = useState('');
  const [moduleKey, setModuleKey] = useState('');
  const [search, setSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [checked, setChecked] = useState({});
  const [queued, setQueued] = useState({});
  const [decided, setDecided] = useState(0);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(null);
  const [approveAfterEdit, setApproveAfterEdit] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [changes, setChanges] = useState('{}');
  const timers = useRef({});
  const mounted = useRef(true);

  // The overview needs only the counts; the records are loaded a page at a time for the open tab.
  const load = useCallback(async () => {
    if (!supervisor) { setLoading(false); return; }
    setLoading(true);
    try {
      const [groupRows, companyList] = await Promise.all([loadSummary(platform), loadCompanies(country, dashboard).catch(() => null)]);
      if (!mounted.current) return;
      setGroups(groupRows);
      setCompanies(companyList || []);
      setCompaniesFailed(!companyList);
    } catch (error) {
      toast.error(errorText(error, 'Unable to load approvals.'));
    } finally { if (mounted.current) setLoading(false); }
  }, [supervisor, platform, country, dashboard]);

  useEffect(() => { load(); }, [load]);

  // A link in a supervisor email opens its company, module tab and record: ?company=…&module=…&record=…
  const emailLink = useRef(new URLSearchParams(window.location.search));

  const refreshCounts = useCallback(() => loadSummary(platform)
    .then((groupRows) => { if (mounted.current) setGroups(groupRows); })
    .catch(() => {}), [platform]);

  const loadMine = useCallback(async () => {
    setMineLoading(true);
    try {
      const { data } = await api.get(`approval-workflow/${platform}/mine`);
      if (!mounted.current) return;
      setMine(data.submissions || []);
      setMineLoaded(true);
    } catch (error) {
      if (mounted.current) toast.error(errorText(error, 'Unable to load your submissions.'));
    } finally { if (mounted.current) setMineLoading(false); }
  }, [platform]);

  // My submissions are loaded only when that tab is opened.
  useEffect(() => { if (supervisor && view === 'mine' && !mineLoaded) loadMine(); }, [supervisor, view, mineLoaded, loadMine]);

  // Only the open company and module tab is loaded, one page at a time.
  useEffect(() => {
    if (!supervisor || !companyId || !moduleKey) { setPageData(EMPTY_PAGE); return undefined; }
    let live = true;
    setPageLoading(true);
    loadPendingPage(platform, { company: companyId, module: moduleKey, page: pageNo, search: searchQuery })
      .then((data) => {
        if (!live || !mounted.current) return;
        setPageData(data);
        if (data.page !== pageNo) setPageNo(data.page);
      })
      .catch((error) => { if (live && mounted.current) { setPageData(EMPTY_PAGE); toast.error(errorText(error, 'Unable to load approvals.')); } })
      .finally(() => { if (live && mounted.current) setPageLoading(false); });
    return () => { live = false; };
  }, [supervisor, platform, companyId, moduleKey, pageNo, searchQuery, reloadKey]);

  // The search goes to the server once typing stops.
  useEffect(() => {
    const text = search.trim();
    if (text === searchQuery) return undefined;
    const timer = setTimeout(() => { setSearchQuery(text); setPageNo(1); }, 350);
    return () => clearTimeout(timer);
  }, [search, searchQuery]);

  // Decided records leave the counts at once; the counts and the page are then read again.
  const settle = useCallback((decidedRows) => {
    if (!decidedRows.length) return;
    setGroups((items) => items.map((g) => {
      const n = decidedRows.filter((row) => row.module === g.module && String(row.company_id) === String(g.company_id)).length;
      return n ? { ...g, pending: Math.max(0, g.pending - n) } : g;
    }));
    setDecided((n) => n + decidedRows.length);
    notifyApprovalsChanged();
    refreshCounts();
    setReloadKey((k) => k + 1);
  }, [refreshCounts]);

  const removePending = settle;

  const commitApprove = useCallback(async (row) => {
    try {
      const { data } = await api.patch(`approval-workflow/${platform}/${row.module}/${encodeURIComponent(row.record_id)}/decision`, { decision: 'approve', reason: '' });
      if (!mounted.current) return;
      settle([row]);
      showDecisionResult(data.workflow?.status, data.notification);
    } catch (error) {
      if (mounted.current) toast.error(`${refOf(row)}: ${errorText(error, 'Unable to approve.')}`);
    } finally {
      if (mounted.current) setQueued((q) => { const next = { ...q }; delete next[keyOf(row)]; return next; });
    }
  }, [platform, settle]);

  // An approval waiting for Undo is still sent if the page closes first.
  useEffect(() => {
    mounted.current = true;
    const waiting = timers.current;
    return () => {
      mounted.current = false;
      Object.values(waiting).forEach(({ timer, row }) => { clearTimeout(timer); commitApprove(row); });
    };
  }, [commitApprove]);

  const companyById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const listedGroups = useMemo(() => inCatalog(groups, companies), [groups, companies]);
  const queuedRows = Object.values(queued);
  const matches = (company, module) => (item) => (!company || String(item.company_id) === company) && (!module || item.module === module);
  const count = (company, module) => Math.max(0, sumPending(listedGroups.filter(matches(company, module))) - queuedRows.filter(matches(company, module)).length);
  const listedTotal = count();

  const company = companyById.get(companyId) || null;
  const tabs = company ? company.modules : [];
  const overviewModules = useMemo(() => {
    const seen = new Map();
    companies.forEach((c) => c.modules.forEach((m) => { if (!seen.has(m.key)) seen.set(m.key, m); }));
    return [...seen.values()];
  }, [companies]);

  const rows = pageData.rows.filter((row) => !queued[keyOf(row)]);

  const isExport = (row) => platform === '3ts' && row.module === 'export';
  const pickable = rows.filter((row) => !isExport(row) && mayReviewModule(row.module));
  const checkedRows = pickable.filter((row) => checked[keyOf(row)]);
  const allChecked = pickable.length > 0 && checkedRows.length === pickable.length;

  const closePanel = () => { setSelected(null); setDetail(null); setForm(null); };
  // A company opens on the module given, else its first module with pending records.
  const chooseCompany = (id, module) => {
    const next = companyById.get(id);
    const first = next ? module || next.modules.find((m) => count(id, m.key) > 0)?.key || next.modules[0]?.key || '' : '';
    setCompanyId(id); setModuleKey(first); setPageNo(1); setSearch(''); setSearchQuery(''); setChecked({}); closePanel();
  };
  const chooseModule = (key) => { setModuleKey(key); setPageNo(1); setChecked({}); closePanel(); };
  useEffect(() => {
    const params = emailLink.current;
    const linkCompany = params.get('company');
    if (loading || !linkCompany || !companies.length) return;
    emailLink.current = new URLSearchParams();
    window.history.replaceState(window.history.state, '', window.location.pathname);
    const target = companyById.get(linkCompany);
    if (!target) return;
    const linkModule = params.get('module');
    const known = target.modules.some((m) => m.key === linkModule);
    setView('review');
    chooseCompany(linkCompany, known ? linkModule : undefined);
    const record = params.get('record');
    if (known && record) openRow({ module: linkModule, record_id: record, company_id: linkCompany });
  }, [loading, companies]); // eslint-disable-line react-hooks/exhaustive-deps

  const goToPage = (n) => { setPageNo(n); setChecked({}); closePanel(); };
  const refreshAll = () => { load(); setReloadKey((k) => k + 1); if (view === 'mine') loadMine(); };

  // The panel shows the same fields as the module's table and edit form, with the record's photos and documents.
  const openRow = async (row) => {
    // Exports are reviewed item by item in their own view on this page.
    if (isExport(row)) { setSelected(row); setDetail(null); setForm(null); setDetailLoading(false); return; }
    const path = `approval-workflow/${platform}/${row.module}/${encodeURIComponent(row.record_id)}`;
    setSelected(row); setDetail(null); setForm(null); setDetailLoading(true);
    try {
      const [{ data }, formRes] = await Promise.all([api.get(path), api.get(`${path}/edit-form`).catch(() => null)]);
      if (!mounted.current) return;
      setDetail(data.approval);
      setForm(formRes?.data?.form || null);
      const editable = data.approval.permissions?.editableFields || [];
      setChanges(JSON.stringify(Object.fromEntries(editable.map((field) => [field, data.approval.record?.[field] ?? null])), null, 2));
    } catch (error) {
      toast.error(errorText(error, 'Unable to open this record.'));
      closePanel();
    } finally { if (mounted.current) setDetailLoading(false); }
  };

  // After a decision in the review panel, the next record in the list opens.
  const openNext = (decidedRows) => {
    if (!selected || !decidedRows.some((row) => keyOf(row) === keyOf(selected))) return;
    const keys = new Set(decidedRows.map(keyOf));
    const index = rows.findIndex((item) => keyOf(item) === keyOf(selected));
    const rest = rows.filter((item) => !keys.has(keyOf(item)) && !isExport(item));
    const next = rest[index] || rest[index - 1];
    if (next) openRow(next); else closePanel();
  };

  const approve = (row) => {
    const key = keyOf(row);
    setQueued((q) => ({ ...q, [key]: row }));
    setChecked((c) => { const next = { ...c }; delete next[key]; return next; });
    openNext([row]);
    const timer = setTimeout(() => { delete timers.current[key]; commitApprove(row); }, UNDO_MS);
    timers.current[key] = { timer, row };
    const undo = () => {
      clearTimeout(timers.current[key]?.timer);
      delete timers.current[key];
      setQueued((q) => { const next = { ...q }; delete next[key]; return next; });
      toast.dismiss(key);
    };
    toast.info(<UndoToast text={tr('Approving {ref}…', { ref: refOf(row) })} onUndo={undo} />, { toastId: key, autoClose: UNDO_MS });
  };

  const reject = async () => {
    const row = rejecting;
    if (!row || !reason.trim()) return;
    setBusy('reject');
    try {
      const { data } = await api.patch(`approval-workflow/${platform}/${row.module}/${encodeURIComponent(row.record_id)}/decision`, { decision: 'reject', reason: reason.trim() });
      showDecisionResult(data.workflow?.status, data.notification);
      removePending([row]);
      setRejecting(null);
      openNext([row]);
    } catch (error) { toast.error(errorText(error, 'Unable to save the decision.')); }
    finally { setBusy(null); }
  };

  const approveSelected = async () => {
    const list = [...checkedRows];
    setBusy('bulk');
    try {
      const { data } = await api.post(`approval-workflow/${platform}/decisions/bulk`, { items: list.map((row) => ({ module: row.module, recordId: row.record_id })) });
      const results = data.results || [];
      const done = list.filter((row) => results.some((r) => !r.error && r.module === row.module && String(r.recordId) === String(row.record_id)));
      removePending(done);
      openNext(done);
      setChecked({});
      setBulkOpen(false);
      if (done.length) toast.success(tr('Approved {ok} of {n} records. One summary email was sent per company and module.', { ok: done.length, n: list.length }));
      results.filter((r) => r.error).forEach((r) => toast.error(`${r.recordId}: ${r.error}`));
    } catch (error) { toast.error(errorText(error, 'Unable to approve.')); }
    finally { setBusy(null); }
  };

  const afterEdit = async () => {
    const row = editing;
    setEditing(null);
    refreshCounts();
    setReloadKey((k) => k + 1);
    notifyApprovalsChanged();
    if (selected && keyOf(selected) === keyOf(row)) openRow(row);
    if (mayReviewModule(row.module)) setApproveAfterEdit(row);
  };

  const resubmit = async () => {
    let parsed;
    try { parsed = JSON.parse(changes); } catch (_) { toast.error(tr('Corrected record must be valid JSON.')); return; }
    setBusy('resubmit');
    try {
      await api.patch(`approval-workflow/${platform}/${selected.module}/${encodeURIComponent(selected.record_id)}/resubmit`, { changes: parsed });
      toast.success(tr('Corrections resubmitted for approval.'));
      closePanel();
      await loadMine();
    } catch (error) { toast.error(errorText(error, 'Unable to resubmit this record.')); }
    finally { setBusy(null); }
  };

  if (!supervisor) {
    return <div className="container-fluid aw-page"><Card title={tr('Supervisor access required')}><div className="card-body"><p className="mb-0">{tr('Only users with the supervisor role can open Approvals.')}</p></div></Card></div>;
  }

  const late = listedGroups.reduce((n, g) => n + (Number(g.overdue) || 0), 0);
  const stats = [
    { n: listedTotal, label: 'Waiting for review', tone: 'warning', icon: 'M12 8v5M12 16.5v.5' },
    { n: late, label: 'Waiting 7 days or more', tone: 'danger', icon: 'M12 7v5l3 2' },
    { n: companies.filter((c) => count(c.id) > 0).length, label: 'Companies with pending work', tone: 'primary', icon: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6' },
    { n: decided, label: 'Decided this session', tone: 'success', icon: CHECK },
  ];
  const canDecide = Boolean(detail && detail.permissions?.canReview && mayReviewModule(detail.moduleKey || selected?.module));
  const canEdit = Boolean(detail && detail.permissions?.canSupervisorEdit);
  const moduleName = ` · ${tabs.find((t) => t.key === moduleKey)?.label || moduleKey}`;
  const from = pageData.total ? (pageData.page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(pageData.page * PAGE_SIZE, pageData.total);

  return <div className="container-fluid aw-page">
    <div className="row page-titles"><ol className="breadcrumb">
      <li className="breadcrumb-item"><button type="button" className="aw-link" onClick={() => { setView('review'); chooseCompany(''); }}>{tr('Approvals')}</button></li>
      <li className="breadcrumb-item active">{view === 'mine' ? tr('My submissions') : company ? company.name : tr('Overview')}</li>
    </ol></div>

    <div className="aw-viewbar" role="tablist" aria-label={tr('Approvals')}>
      <button type="button" role="tab" aria-selected={view === 'review'} className={view === 'review' ? 'active' : ''} onClick={() => setView('review')}>{tr('To review')} <span>{listedTotal}</span></button>
      <button type="button" role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'active' : ''} onClick={() => { setView('mine'); closePanel(); }}>{tr('My submissions')}{mineLoaded && <span>{mine.length}</span>}</button>
      <Button size="sm" variant="" className="aw-btn aw-btn-outline ms-auto" onClick={refreshAll} disabled={loading || pageLoading || mineLoading}><BusyLabel busy={loading || pageLoading || mineLoading} busyText={tr('Refreshing…')}>{tr('Refresh')}</BusyLabel></Button>
    </div>

    {view === 'review' && <>
      <div className="aw-stats">
        {stats.map((s) => <div key={s.label} className="card aw-stat">
          <span className={`aw-stat-icon ${s.tone}`}><Icon path={s.icon} size={22} /></span>
          <div><div className="aw-stat-n">{loading ? <Bone w="2.4rem" h="1.6rem" /> : s.n}</div><div className="aw-muted">{tr(s.label)}</div></div>
        </div>)}
      </div>

      <Card icon={FILTER} title={tr('Choose what to review')}>
        <div className="card-body aw-filter">
          <Form.Group className="aw-filter-company">
            <Form.Label htmlFor="aw-company">{tr('Company')}</Form.Label>
            <Form.Select id="aw-company" value={companyId} disabled={loading || !companies.length} onChange={(e) => chooseCompany(e.target.value)}>
              <option value="">{tr('All companies (overview)')}</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{tr('{name} ({n} pending)', { name: c.name, n: count(c.id) })}</option>)}
            </Form.Select>
          </Form.Group>
          {company && <Button variant="" className="aw-btn aw-btn-outline aw-tall" onClick={() => chooseCompany('')}>{tr('Back to overview')}</Button>}
        </div>
        {companiesFailed && !loading && <div className="aw-note d-flex align-items-center justify-content-between gap-3">{tr('Could not load the companies from Email Configuration.')}<Button size="sm" variant="" className="aw-btn aw-btn-outline" onClick={load}>{tr('Try again')}</Button></div>}
      </Card>

      {loading && <section className="card aw-card">
        <div className="card-header aw-card-header" aria-hidden="true"><div className="aw-head"><Bone w="2rem" h="2rem" /><div style={{ flex: 1 }}><Bone w="16rem" h="1rem" className="mb-2" /><Bone w="24rem" h=".7rem" /></div></div></div>
        <SkeletonTable label={tr('Loading the approvals…')} cols={6} rows={5} first={null} />
      </section>}

      {!loading && !company && !companiesFailed && <Card icon={GRID} title={tr('Pending by company and module')} subtitle={tr('Click a number to open that list. An empty cell means the module is not assigned to that company.')}>
        {!companies.length
          ? <div className="aw-empty"><strong>{tr('No companies to show')}</strong><p className="aw-muted mb-0">{tr('No company has a module in Email Configuration yet.')}</p></div>
          : <div className="table-responsive"><table className="table aw-table mb-0">
            <thead><tr><th>{tr('Company')}</th>{overviewModules.map((m) => <th key={m.key}>{m.label}</th>)}<th>{tr('Total')}</th></tr></thead>
            <tbody>{companies.map((c) => <tr key={c.id}>
              <td><button type="button" className="aw-link fw-semibold" onClick={() => chooseCompany(c.id)}>{c.name}</button></td>
              {overviewModules.map((m) => {
                if (!c.modules.some((cm) => cm.key === m.key)) return <td key={m.key} title={tr('Not assigned')} />;
                const n = count(c.id, m.key);
                return <td key={m.key}>{n ? <button type="button" className="aw-count" aria-label={tr('{n} pending {module} for {company}', { n, module: m.label, company: c.name })} onClick={() => chooseCompany(c.id, m.key)}>{n}</button> : <span className="aw-muted">0</span>}</td>;
              })}
              <td className="fw-bold">{count(c.id)}</td>
            </tr>)}</tbody>
          </table></div>}
      </Card>}

      {!loading && company && selected && isExport(selected) && <ExportApproval platform={platform} row={selected} companyName={company.name}
        onClose={closePanel} onSettled={(row) => settle([row])} onChanged={() => { refreshCounts(); notifyApprovalsChanged(); }} />}

      {!loading && company && !(selected && isExport(selected)) && <div className="aw-split">
        <Card className="aw-main" icon={LIST} title={tr('{company} · pending records', { company: company.name })}>
          <div className="aw-tabs" role="tablist" aria-label={tr('Module')}>
            {tabs.map((t) => { const n = count(company.id, t.key); return <button key={t.key} type="button" role="tab" aria-selected={moduleKey === t.key} className={`${moduleKey === t.key ? 'active' : ''} ${n ? '' : 'empty'}`} onClick={() => chooseModule(t.key)}>{t.label} <span>{n}</span></button>; })}
          </div>
          <div className="aw-toolbar">
            <Form.Check id="aw-all" type="checkbox" label={tr('Select all')} checked={allChecked} disabled={!pickable.length} onChange={() => setChecked(allChecked ? {} : Object.fromEntries(pickable.map((row) => [keyOf(row), true])))} />
            <Button variant="" className="aw-btn aw-btn-success" size="sm" disabled={!checkedRows.length} onClick={() => setBulkOpen(true)}>{tr('Approve selected ({n})', { n: checkedRows.length })}</Button>
            <Form.Control type="search" aria-label={tr('Search records')} placeholder={tr('Search reference or lot number')} value={search} onChange={(e) => setSearch(e.target.value)} className="aw-search" />
            <span className="aw-muted">{tr('Oldest first')}</span>
          </div>
          {pageLoading && !rows.length
            ? <SkeletonTable label={tr('Loading records…')} cols={7} rows={6} />
            : !rows.length
            ? <div className="aw-empty"><span className="aw-empty-icon"><Icon path={CHECK} size={26} /></span><strong>{tr('All caught up')}</strong><p className="aw-muted mb-0">{tr('Nothing waiting for {where}.', { where: company.name + moduleName })}</p></div>
            : <div className="table-responsive"><table className="table aw-table mb-0">
              <thead><tr><th className="aw-check"><span className="visually-hidden">{tr('Select')}</span></th><th>{tr('Reference')}</th><th>{tr('Module')}</th><th>{tr('Submitted on')}</th><th>{tr('Waiting')}</th><th>{tr('Why pending')}</th><th>{tr('Action')}</th></tr></thead>
              <tbody>{rows.map((row) => {
                const key = keyOf(row), days = daysWaiting(row.submitted_at), reviewable = mayReviewModule(row.module), ref = refOf(row);
                return <tr key={key} className={selected && keyOf(selected) === key ? 'aw-selected' : ''}>
                  <td className="aw-check">{!isExport(row) && reviewable && <Form.Check type="checkbox" aria-label={tr('Select {ref}', { ref })} checked={!!checked[key]} onChange={() => setChecked((c) => ({ ...c, [key]: !c[key] }))} />}</td>
                  <td><button type="button" className="aw-link fw-semibold" onClick={() => openRow(row)}>{ref}</button></td>
                  <td>{row.moduleLabel || row.module}</td>
                  <td className="text-nowrap">{row.submitted_at ? new Date(row.submitted_at).toLocaleDateString() : '—'}</td>
                  <td><span className={`aw-wait ${waitTone(days)}`}>{waitLabel(days)}</span></td>
                  <td>{whyPending(row)}</td>
                  <td className="text-nowrap">{isExport(row)
                    ? <Button size="sm" variant="" className="aw-btn aw-btn-outline" onClick={() => openRow(row)}>{tr('Review export')}</Button>
                    : <div className="aw-actions">
                      {reviewable && <button type="button" className="aw-icon aw-icon-success" title={tr('Approve')} aria-label={tr('Approve {ref}', { ref })} onClick={() => approve(row)}><Icon path={CHECK} /></button>}
                      {reviewable && <button type="button" className="aw-icon aw-icon-danger" title={tr('Disapprove')} aria-label={tr('Disapprove {ref}', { ref })} onClick={() => { setRejecting(row); setReason(''); }}><Icon path={CROSS} /></button>}
                      <button type="button" className="aw-icon aw-icon-edit" title={tr('Edit')} aria-label={tr('Edit {ref}', { ref })} onClick={() => setEditing(row)}><Icon path={PENCIL} size={17} /></button>
                    </div>}</td>
                </tr>;
              })}</tbody>
            </table></div>}
          {pageData.total > 0 && <nav className="aw-pager" aria-label={tr('Pages')}>
            <span className="aw-muted">{tr('{from}–{to} of {total}', { from, to, total: pageData.total })}</span>
            <div className="aw-pager-buttons">
              <button type="button" disabled={pageLoading || pageData.page <= 1} onClick={() => goToPage(pageData.page - 1)}>‹ {tr('Previous')}</button>
              <span className="aw-pager-current">{tr('Page {page} of {pages}', { page: pageData.page, pages: pageData.pages })}</span>
              <button type="button" disabled={pageLoading || pageData.page >= pageData.pages} onClick={() => goToPage(pageData.page + 1)}>{tr('Next')} ›</button>
            </div>
          </nav>}
        </Card>

        {selected && <ReviewPanel platform={platform} row={selected} detail={detail} form={form} loading={detailLoading} companyName={company.name}
          canDecide={canDecide} canEdit={canEdit} onClose={closePanel}
          onApprove={() => approve(selected)} onReject={() => { setRejecting(selected); setReason(''); }} onEdit={() => setEditing(selected)} />}
      </div>}
    </>}

    {view === 'mine' && selected && isExport(selected) && <ExportApproval platform={platform} row={selected} companyName={selected.company_name} onClose={closePanel} />}

    {view === 'mine' && !(selected && isExport(selected)) && <div className="aw-split">
      <Card className="aw-main" icon={LIST} title={tr('My submissions')} subtitle={tr('Records you submitted, or that you correct as Trace Agent.')}>
        {mineLoading && !mineLoaded ? <SkeletonTable label={tr('Loading your submissions…')} cols={5} rows={6} first={null} />
          : !mine.length ? <div className="aw-empty"><strong>{tr('No submissions found')}</strong></div>
          : <div className="table-responsive"><table className="table aw-table mb-0">
            <thead><tr><th>{tr('Reference')}</th><th>{tr('Module')}</th><th>{tr('Company')}</th><th>{tr('Status')}</th><th>{tr('Submitted on')}</th></tr></thead>
            <tbody>{mine.map((row) => <tr key={keyOf(row)} className={selected && keyOf(selected) === keyOf(row) ? 'aw-selected' : ''}>
              <td><button type="button" className="aw-link fw-semibold" onClick={() => openRow(row)}>{refOf(row)}</button></td>
              <td>{row.moduleLabel || row.module}</td>
              <td>{row.company_name || row.company_id || '—'}</td>
              <td><span className={`aw-status ${statusClass(row.status)}`}>{tr(row.status)}</span></td>
              <td>{row.submitted_at ? new Date(row.submitted_at).toLocaleDateString() : '—'}</td>
            </tr>)}</tbody>
          </table></div>}
      </Card>
      {selected && <ReviewPanel platform={platform} row={selected} detail={detail} form={form} loading={detailLoading} companyName={selected.company_name} canDecide={false} canEdit={false} onClose={closePanel}>
        {detail?.permissions?.canResubmit && <div className="mt-3">
          <Form.Group className="mb-3"><Form.Label>{tr('Corrected record fields (JSON)')}</Form.Label><Form.Control as="textarea" rows={8} value={changes} onChange={(e) => setChanges(e.target.value)} /></Form.Group>
          <Button variant="" className="aw-btn aw-btn-primary" disabled={busy === 'resubmit'} onClick={resubmit}><BusyLabel busy={busy === 'resubmit'} busyText={tr('Submitting…')}>{tr('Resubmit for approval')}</BusyLabel></Button>
        </div>}
      </ReviewPanel>}
    </div>}

    <Modal show={!!rejecting} onHide={() => busy !== 'reject' && setRejecting(null)} centered contentClassName="aw-modal">
      <Modal.Header closeButton><Modal.Title as="h5">{tr('Disapprove {ref}?', { ref: refOf(rejecting) })}</Modal.Title></Modal.Header>
      <Modal.Body>
        <p>{tr('The reason goes to the Trace Agent in the Not Approved email, with the steps to correct and resubmit.')}</p>
        <div className="aw-chips">{QUICK_REASONS.map((label) => { const text = tr(label); return <button key={label} type="button" onClick={() => setReason((r) => (r.trim() ? `${r.trim()}\n${text}.` : `${text}.`))}>+ {text}</button>; })}</div>
        <Form.Group><Form.Label htmlFor="aw-reason">{tr('Reason (required)')}</Form.Label><Form.Control id="aw-reason" as="textarea" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} /></Form.Group>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="" className="aw-btn aw-btn-ghost" disabled={busy === 'reject'} onClick={() => setRejecting(null)}>{tr('Cancel')}</Button>
        <Button variant="" className="aw-btn aw-btn-danger" disabled={!reason.trim() || busy === 'reject'} onClick={reject}><BusyLabel busy={busy === 'reject'} busyText={tr('Disapproving…')}>{tr('Disapprove and notify')}</BusyLabel></Button>
      </Modal.Footer>
    </Modal>

    <Modal show={bulkOpen} onHide={() => busy !== 'bulk' && setBulkOpen(false)} centered contentClassName="aw-modal">
      <Modal.Header closeButton><Modal.Title as="h5">{tr('Approve {n} records?', { n: checkedRows.length })}</Modal.Title></Modal.Header>
      <Modal.Body>
        <p className="fw-semibold">{checkedRows.map(refOf).join(', ')}</p>
        <p className="mb-0">{tr('Each Trace Agent gets one summary email for these records, not one email per record.')}</p>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="" className="aw-btn aw-btn-ghost" disabled={busy === 'bulk'} onClick={() => setBulkOpen(false)}>{tr('Cancel')}</Button>
        <Button variant="" className="aw-btn aw-btn-success" disabled={busy === 'bulk'} onClick={approveSelected}><BusyLabel busy={busy === 'bulk'} busyText={tr('Approving…')}>{tr('Approve all')}</BusyLabel></Button>
      </Modal.Footer>
    </Modal>

    <Modal show={!!approveAfterEdit} onHide={() => setApproveAfterEdit(null)} centered contentClassName="aw-modal">
      <Modal.Header closeButton><Modal.Title as="h5">{tr('Saved {ref}', { ref: refOf(approveAfterEdit) })}</Modal.Title></Modal.Header>
      <Modal.Body>{tr('Your changes are saved and the record is pending again. Approve it now?')}</Modal.Body>
      <Modal.Footer>
        <Button variant="" className="aw-btn aw-btn-outline" onClick={() => setApproveAfterEdit(null)}>{tr('Keep pending')}</Button>
        <Button variant="" className="aw-btn aw-btn-success" onClick={() => { const row = approveAfterEdit; setApproveAfterEdit(null); approve(row); }}>{tr('Approve now')}</Button>
      </Modal.Footer>
    </Modal>

    {editing && <SupervisorEditModal show onHide={() => setEditing(null)} platform={platform} moduleKey={editing.module} recordId={editing.record_id} onSaved={afterEdit} />}
  </div>;
}

// A photo or document of the record, loaded through the API like in the edit form.
function StoredFile({ platform, row, file }) {
  const state = useStoredFile(platform, row.module, row.record_id, file.name, Boolean(file.stored));
  const href = state.url || state.driveUrl;
  let body;
  if (!file.value) body = <span className="aw-muted">{tr('Not uploaded')}</span>;
  else if (state.loading) body = <div role="status"><span className="visually-hidden">{tr('Loading the file…')}</span><Bone h="96px" className="aw-bone-thumb" /></div>;
  else if (state.error) body = <span className="aw-muted">{tr('Could not load the file')}</span>;
  else if (state.url && file.kind === 'image') body = <a href={state.url} target="_blank" rel="noreferrer"><img src={state.url} alt={file.name} className="aw-thumb" /></a>;
  else if (href) body = <a href={href} target="_blank" rel="noreferrer">{tr('Open document')}</a>;
  else body = <span className="aw-muted">{file.value.split('/').pop()}</span>;
  return <div className="aw-file"><div className="aw-file-label">{file.name}</div>{body}</div>;
}

function ReviewPanel({ platform, row, detail, form, loading, companyName, canDecide, canEdit, onClose, onApprove, onReject, onEdit, children }) {
  const display = detail?.displayRecord || detail?.record || {};
  // Labels and order of the module's table (the edit form's fields); concession names come from displayRecord.
  const fields = form
    ? form.fields.map((field) => [field.name, shown(display[field.name]) ?? shown(field.value)]).filter(([, value]) => value !== null)
    : Object.entries(display).map(([key, value]) => [key, shown(value)]).filter(([, value]) => value !== null);
  const files = form?.files || [];
  return <aside className="card aw-card aw-panel" aria-label={tr('Record review')}>
    <div className="card-header aw-card-header">
      <div><div className="aw-muted">{row.moduleLabel || row.module}{companyName ? ` · ${companyName}` : ''}</div><h4 className="card-title mt-1">{refOf(row)}</h4>{row.reference && row.reference !== row.record_id && <div className="aw-muted small">{tr('ID')} {row.record_id}</div>}</div>
      <button type="button" className="aw-icon" aria-label={tr('Close review panel')} onClick={onClose}><Icon path={CROSS} size={16} /></button>
    </div>
    <div className="card-body">
      {loading && <PanelSkeleton label={tr('Loading the record…')} />}
      {!loading && detail && <>
        <div className="mb-3"><span className={`aw-status ${statusClass(detail.workflow?.status)}`}>{tr(detail.workflow?.status)}</span></div>
        {detail.workflow?.rejection_reason && <div className="alert alert-warning aw-pre">{detail.workflow.rejection_reason}</div>}
        <dl className="aw-fields">{fields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {!!files.length && <div className="mt-3">
          <h5 className="aw-subtitle">{tr('Photos and documents')}</h5>
          <div className="aw-files">{files.map((file) => <StoredFile key={file.name} platform={platform} row={row} file={file} />)}</div>
        </div>}
        {!!detail.history?.length && <div className="mt-3">
          <h5 className="aw-subtitle">{tr('History')}</h5>
          <ol className="aw-history">{detail.history.map((entry, index) => <li key={entry.id || index}>
            <strong>{tr(HISTORY_LABELS[entry.action] || entry.action)}</strong> · {entry.actor_name || entry.actor_email || tr('System')}{entry.created_at ? ` · ${new Date(entry.created_at).toLocaleString()}` : ''}
            {entry.reason && <div className="aw-muted aw-pre">{entry.reason}</div>}
          </li>)}</ol>
        </div>}
        {(canDecide || canEdit) && <div className="aw-panel-actions">
          {canDecide && <Button variant="" className="aw-btn aw-btn-success" onClick={onApprove}>{tr('Approve')}</Button>}
          {canDecide && <Button variant="" className="aw-btn aw-btn-danger" onClick={onReject}>{tr('Disapprove')}</Button>}
          {canEdit && <Button variant="" className="aw-btn aw-btn-outline" onClick={onEdit}>{tr('Edit')}</Button>}
        </div>}
        {canDecide && <p className="aw-muted small mt-2 mb-0">{tr('After a decision the next pending record opens.')}</p>}
        {children}
      </>}
    </div>
  </aside>;
}
