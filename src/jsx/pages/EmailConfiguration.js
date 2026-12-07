import React, { useEffect, useRef, useState } from 'react';
import { Button, Form, Pagination, Tab, Tabs } from 'react-bootstrap';
import { toast } from 'react-toastify';
import CompanyModuleForm from './CompanyModuleForm';
import settingsApi from '../../services/ApprovalApi';
import './EmailConfiguration.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_PERSON = { uid: '', name: '', email: '' };
const emptyForm = () => ({ supervisor: { ...EMPTY_PERSON }, traceAgent: { ...EMPTY_PERSON }, cc: [], enabled: true });
const personLabel = (person) => (person?.name ? `${person.name} <${person.email}>` : person?.email || '');
const formatDate = (value) => (value ? new Date(value).toLocaleString() : '—');
const list = (items) => (items || []).join(', ') || '—';
const describeAssignment = (entry) => (entry ? `Supervisor: ${entry.supervisor?.email || '—'} · Trace Agent: ${entry.traceAgent?.email || '—'} · CC: ${list(entry.cc)}` : '—');
const initials = (person) => (person.name || person.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

const statusOf = (config) => (!config ? { tone: 'none', label: 'Not configured' } : config.enabled === false ? { tone: 'disabled', label: 'Disabled' } : { tone: 'active', label: 'Active' });
const StatusPill = ({ config }) => { const status = statusOf(config); return <span className={`ec-status ${status.tone}`}>{status.label}</span>; };
const DELIVERY_BADGE = { sent: 'bg-success', failed: 'bg-danger', pending: 'bg-warning text-dark', sending: 'bg-warning text-dark' };

// A recipient field that searches dashboard users as the administrator types, and also accepts a typed address.
const PersonPicker = ({ id, label, help, query, person, disabled, onType, onPick }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (value) => {
    onType(value);
    clearTimeout(timer.current);
    const term = value.trim();
    if (term.length < 2) { setSuggestions([]); return; }
    timer.current = setTimeout(() => {
      settingsApi.get('email-configurations/users', { params: { q: term } }).then((response) => {
        setSuggestions(response.data.users || []);
        setOpen(true);
      }).catch(() => setSuggestions([]));
    }, 250);
  };
  const pick = (candidate) => { onPick(candidate); setSuggestions([]); setOpen(false); };

  return <div className="ec-picker">
    <Form.Label htmlFor={id} className="fw-semibold">{label}</Form.Label>
    <Form.Control id={id} type="text" autoComplete="off" value={query} disabled={disabled} placeholder="Search by name or email, or type an address"
      onFocus={() => suggestions.length && setOpen(true)} onBlur={() => setOpen(false)} onChange={(event) => type(event.target.value)} />
    {open && suggestions.length > 0 && <div className="list-group shadow ec-suggestions">
      {suggestions.map((candidate) => <button type="button" key={candidate.uid} className="list-group-item list-group-item-action" onMouseDown={(event) => event.preventDefault()} onClick={() => pick(candidate)}>
        <strong>{candidate.name || candidate.email}</strong><span className="d-block small text-muted">{candidate.email}{candidate.company ? ` · ${candidate.company}` : ''}</span>
      </button>)}
    </div>}
    {person.uid && <div className="ec-person"><span className="ec-avatar">{initials(person)}</span><span><strong className="d-block">{person.name || person.email}</strong><span className="text-muted">{person.email}</span></span></div>}
    {help && <Form.Text muted>{help}</Form.Text>}
  </div>;
};

// Page controls under a table: rows per page, the range shown, and page links around the current page.
const PAGE_SIZES = [10, 25, 50];
const TablePager = ({ total, page, pageSize, onPage, onPageSize }) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);
  return <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
    <div className="d-flex align-items-center gap-2 ec-hint">
      <Form.Label htmlFor="delivery-page-size" className="mb-0">Rows per page</Form.Label>
      <Form.Select id="delivery-page-size" size="sm" style={{ width: 'auto' }} value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
        {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </Form.Select>
      <span>{`Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}</span>
    </div>
    {pages > 1 && <Pagination size="sm" className="mb-0">
      <Pagination.First disabled={page === 1} onClick={() => onPage(1)} />
      <Pagination.Prev disabled={page === 1} onClick={() => onPage(page - 1)} />
      {numbers.map((number) => <Pagination.Item key={number} active={number === page} onClick={() => onPage(number)}>{number}</Pagination.Item>)}
      <Pagination.Next disabled={page === pages} onClick={() => onPage(page + 1)} />
      <Pagination.Last disabled={page === pages} onClick={() => onPage(pages)} />
    </Pagination>}
  </div>;
};

const Empty = ({ children }) => <div className="text-center text-muted py-4">{children}</div>;

// Supervisor, Trace Agent and CC fields of the company configuration form.
const RecipientFields = ({ prefix, form, setForm, supervisorQuery, setSupervisorQuery, traceAgentQuery, setTraceAgentQuery, ccEntry, setCcEntry, saving }) => {
  const allEmails = [form.supervisor.email, form.traceAgent?.email, ...form.cc].filter(Boolean).map((item) => item.toLowerCase());
  const setPerson = (role, setQuery) => ({
    onType: (value) => { setQuery(value); setForm((current) => ({ ...current, [role]: { uid: '', name: '', email: value.trim() } })); },
    onPick: (candidate) => { setForm((current) => ({ ...current, [role]: { uid: candidate.uid, name: candidate.name, email: candidate.email } })); setQuery(personLabel(candidate)); },
  });
  const addCc = () => {
    const email = ccEntry.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) { toast.error('Enter a valid CC email address.'); return; }
    if (allEmails.includes(email)) { toast.error('This address is already in the configuration.'); return; }
    setForm((current) => ({ ...current, cc: [...current.cc, email] }));
    setCcEntry('');
  };
  return <div className="row g-4">
    <div className="col-md-6">
      <PersonPicker id={`${prefix}supervisor-email`} label="Supervisor Email" help="Receives each new submission to approve or disapprove." query={supervisorQuery} person={form.supervisor} disabled={saving} {...setPerson('supervisor', setSupervisorQuery)} />
    </div>
    <div className="col-md-6">
      <PersonPicker id={`${prefix}trace-agent-email`} label="Responsible Trace Agent Email" help="Receives the outcome when submitted data is approved or disapproved." query={traceAgentQuery} person={form.traceAgent || EMPTY_PERSON} disabled={saving} {...setPerson('traceAgent', setTraceAgentQuery)} />
    </div>
    <div className="col-12">
      <Form.Label htmlFor={`${prefix}cc-email`} className="fw-semibold">CC Emails</Form.Label>
      <div className="input-group mb-2" style={{ maxWidth: 520 }}>
        <Form.Control id={`${prefix}cc-email`} type="email" value={ccEntry} disabled={saving} placeholder="name@example.com" onChange={(event) => setCcEntry(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCc(); } }} />
        <Button variant="outline-primary" disabled={saving} onClick={addCc}>Add</Button>
      </div>
      {!form.cc.length ? <span className="ec-hint">No CC recipients. Press Enter or Add to include an address.</span>
        : <div className="ec-chips">{form.cc.map((email) => <span key={email} className="ec-chip">{email}<button type="button" aria-label={`Remove ${email}`} disabled={saving} onClick={() => setForm((current) => ({ ...current, cc: current.cc.filter((item) => item !== email) }))}>×</button></span>)}</div>}
    </div>
  </div>;
};

const EmailConfiguration = ({ country }) => {
  const dashboard = localStorage.getItem('_dash') === '3ts' ? '3ts' : 'gold';
  const user = JSON.parse(localStorage.getItem('_authUsr') || '{}');
  const isAdmin = user.type === 'minexx';
  const [catalog, setCatalog] = useState(null);
  const [adding, setAdding] = useState(false);
  const [configurations, setConfigurations] = useState([]);
  const [moduleKey, setModuleKey] = useState('');
  const platform = catalog?.platform;
  const companies = catalog?.companies || [];
  const [companyId, setCompanyId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [supervisorQuery, setSupervisorQuery] = useState('');
  const [traceAgentQuery, setTraceAgentQuery] = useState('');
  const [ccEntry, setCcEntry] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('coverage');
  const [audit, setAudit] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [deliveries, setDeliveries] = useState([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);
  const [deliveryPage, setDeliveryPage] = useState(1);
  const [deliveryPageSize, setDeliveryPageSize] = useState(PAGE_SIZES[0]);
  const deliveryRows = deliveries.slice((deliveryPage - 1) * deliveryPageSize, deliveryPage * deliveryPageSize);

  const selectedCompany = companies.find((item) => String(item.id) === String(companyId));
  const modules = selectedCompany?.modules || [];
  const selectedModule = modules.find(item => item.key === moduleKey);
  const coveredCompanies = companies.filter(c => c.modules.some(m => m.key === moduleKey));
  const configFor = (company) => configurations.find((item) => item.module === moduleKey && item.platform === platform && String(item.companyId) === String(company));
  const saved = configFor(companyId);
  const moduleLabel = (key) => catalog?.registered?.find((item) => item.key === key)?.label || modules.find((item) => item.key === key)?.label || key;
  const configurationPath = `email-configurations/company/${moduleKey}/${platform}/${encodeURIComponent(companyId)}`;
  const activeCount = coveredCompanies.filter((company) => statusOf(configFor(company.id)).tone === 'active').length;

  useEffect(() => {
    if (!isAdmin) return;
    setLoadingDeliveries(true);
    settingsApi.get('email-configurations/deliveries').then((response) => { setDeliveries(response.data.deliveries || []); setDeliveryPage(1); })
      .catch((error) => toast.error(error.response?.data?.message || 'Unable to load email delivery history.'))
      .finally(() => setLoadingDeliveries(false));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setLoading(true);
    setCatalog(null);
    setAdding(false);
    settingsApi.get('email-configurations/catalog', { params: { country, dashboard } }).then(({ data }) => {
      if (!active) return;
      setCatalog(data);
      setConfigurations(data.configurations);
      setCompanyId(data.companies[0]?.id || '');
      setModuleKey(data.companies[0]?.modules[0]?.key || '');
    }).catch(error => {
      if (active) toast.error(error.response?.data?.message || 'Unable to load company modules.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAdmin, country, dashboard]);

  const selectCompany = id => {
    setCompanyId(id);
    setModuleKey(companies.find(item => item.id === id)?.modules[0]?.key || '');
    setAdding(false);
    setCcEntry('');
  };

  const addModule = async fields => {
    setSaving(true);
    try {
      const { data } = await settingsApi.post('email-configurations/catalog/modules', { ...fields, country, dashboard, companyId });
      setCatalog(current => ({ ...current, companies: current.companies.map(c => c.id === companyId ? { ...c, modules: [...c.modules, data.module] } : c) }));
      setModuleKey(data.module.key);
      setAdding(false);
      toast.success('Module added.');
    } finally { setSaving(false); }
  };

  useEffect(() => {
    if (saved) {
      setForm({ supervisor: saved.supervisor || { ...EMPTY_PERSON }, traceAgent: saved.traceAgent || { ...EMPTY_PERSON }, cc: saved.cc || [], enabled: saved.enabled !== false });
      setSupervisorQuery(personLabel(saved.supervisor));
      setTraceAgentQuery(personLabel(saved.traceAgent));
    } else {
      setForm(emptyForm());
      setSupervisorQuery('');
      setTraceAgentQuery('');
    }
    setAudit([]);
  }, [moduleKey, platform, companyId, saved]);

  // The change history follows the selected company and module while its tab is open.
  useEffect(() => {
    if (tab !== 'history' || !companyId || !moduleKey || !platform) return undefined;
    let active = true;
    setLoadingAudit(true);
    settingsApi.get(`${configurationPath}/audit`).then((response) => { if (active) setAudit(response.data.audit || []); })
      .catch((error) => { if (active) toast.error(error.response?.data?.message || 'Unable to load configuration history.'); })
      .finally(() => { if (active) setLoadingAudit(false); });
    return () => { active = false; };
  }, [tab, configurationPath, companyId, moduleKey, platform, saved?.revision]);

  const save = async () => {
    const supervisorEmail = String(form.supervisor.email || '').trim().toLowerCase();
    const traceAgentEmail = String(form.traceAgent?.email || '').trim().toLowerCase();
    if (!selectedModule || !selectedCompany) { toast.error('Select a module and company.'); return; }
    if (!supervisorEmail && !traceAgentEmail) { toast.error('Configure a Supervisor or a Trace Agent.'); return; }
    if (supervisorEmail && !EMAIL_PATTERN.test(supervisorEmail)) { toast.error('Enter or select a valid supervisor email.'); return; }
    if (traceAgentEmail && !EMAIL_PATTERN.test(traceAgentEmail)) { toast.error('Enter or select a valid Trace Agent email.'); return; }
    if (form.cc.some((email) => !EMAIL_PATTERN.test(email))) { toast.error('Remove invalid CC email addresses before saving.'); return; }
    setSaving(true);
    try {
      const response = await settingsApi.put(configurationPath, {
        country, companyName: selectedCompany.name,
        supervisor: { ...form.supervisor, email: supervisorEmail },
        traceAgent: traceAgentEmail ? { ...form.traceAgent, email: traceAgentEmail } : null,
        cc: form.cc,
        enabled: form.enabled,
      });
      const savedConfig = response.data.configuration;
      setConfigurations((current) => [...current.filter((item) => item.id !== `${moduleKey}__${platform}__${companyId}`), { ...savedConfig, id: `${moduleKey}__${platform}__${companyId}` }]);
      toast.success('Company email configuration saved.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to save email configuration.'); }
    finally { setSaving(false); }
  };

  const removeConfiguration = async () => {
    if (!saved || !window.confirm(`Remove the ${selectedModule?.label} email configuration for ${selectedCompany?.name}?`)) return;
    setSaving(true);
    try {
      await settingsApi.delete(configurationPath);
      setConfigurations((current) => current.filter((item) => item.id !== `${moduleKey}__${platform}__${companyId}`));
      setForm(emptyForm());
      setSupervisorQuery('');
      setTraceAgentQuery('');
      toast.success('Company email configuration removed.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to remove email configuration.'); }
    finally { setSaving(false); }
  };

  if (!isAdmin) return <div className="alert alert-danger">Email Configuration is available to Minexx administrators only.</div>;

  return <div className="email-config">
    <div className="row page-titles"><ol className="breadcrumb"><li className="breadcrumb-item">Settings</li><li className="breadcrumb-item active">Email Configuration</li></ol></div>

    <div className="ec-header">
      <div>
        <h2>Email Configuration</h2>
        <p>Choose who is notified when a company submits a record for a module. The Supervisor receives new submissions to review; the Trace Agent receives the approval or disapproval of submitted data; CC recipients are copied on both.</p>
      </div>
    </div>

    {loading ? <div className="card"><div className="card-body"><Empty>Loading configurations…</Empty></div></div> : <>
      {/* 1. What is being configured */}
      <div className="card">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-md-5">
              <Form.Label htmlFor="notification-company" className="fw-semibold">Company</Form.Label>
              <Form.Select id="notification-company" aria-describedby="notification-company-count" disabled={saving || !companies.length} value={companyId} onChange={e => selectCompany(e.target.value)}>
                {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Form.Select>
              <span id="notification-company-count" className="ec-hint">{`${companies.length} ${companies.length === 1 ? 'company' : 'companies'} in ${country}`}</span>
            </div>
            <div className="col-md-4">
              <Form.Label htmlFor="notification-module" className="fw-semibold">Module</Form.Label>
              <Form.Select id="notification-module" value={moduleKey} disabled={saving || !modules.length} onChange={e => setModuleKey(e.target.value)}>
                {!modules.length && <option value="">No assigned modules</option>}
                {modules.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
              </Form.Select>
              <span className="ec-hint">&nbsp;</span>
            </div>
            <div className="col-md-3 d-grid">
              {selectedCompany && <Button variant={adding ? 'outline-secondary' : 'outline-primary'} disabled={saving} onClick={() => setAdding(!adding)}>{adding ? 'Close module setup' : 'Add module'}</Button>}
              <span className="ec-hint">&nbsp;</span>
            </div>
          </div>
          {adding && selectedCompany && <div className="mt-3"><CompanyModuleForm key={companyId} catalog={catalog} company={selectedCompany} onSave={addModule} /></div>}
        </div>
      </div>

      {!companies.length ? <div className="alert alert-info">No companies are available for {country} on this platform.</div>
        : !selectedModule ? <div className="card"><div className="card-body"><Empty>Select or add a module to configure recipients.</Empty></div></div>
        : <div className="row">
          {/* 2. Who is notified */}
          <div className="col-xl-8">
            <div className="card">
              <div className="card-header">
                <h3>Recipients · {selectedCompany.name} · {selectedModule.label}</h3>
                <StatusPill config={saved} />
              </div>
              <div className="card-body">
                {!saved && <div className="alert alert-info py-2 small">No configuration saved: submissions for this company and module are kept for review, but no email is sent until a recipient is saved.</div>}
                {saved?.enabled === false && <div className="alert alert-warning py-2 small">This configuration is disabled: no emails are sent for this company and module.</div>}
                <RecipientFields prefix="" form={form} setForm={setForm} supervisorQuery={supervisorQuery} setSupervisorQuery={setSupervisorQuery}
                  traceAgentQuery={traceAgentQuery} setTraceAgentQuery={setTraceAgentQuery} ccEntry={ccEntry} setCcEntry={setCcEntry} saving={saving} />
              </div>
              <div className="card-footer">
                <Form.Check type="switch" id="configuration-enabled" label="Send notifications for this company and module" checked={form.enabled} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} />
                <div className="d-flex gap-2">
                  {saved && <Button variant="outline-danger" onClick={removeConfiguration} disabled={saving}>Remove</Button>}
                  <Button onClick={save} disabled={saving || !selectedCompany}>{saving ? 'Saving…' : 'Save configuration'}</Button>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Current state */}
          <div className="col-xl-4">
            <div className="card">
              <div className="card-header"><h3>Saved configuration</h3></div>
              <div className="card-body">
                <strong className="d-block mb-3">{!saved ? 'No configuration saved' : saved.enabled === false ? 'Configuration disabled' : 'Configuration active'}</strong>
                <dl className="ec-summary mb-0">
                  <dt>Supervisor</dt><dd>{saved?.supervisor?.email || '—'}</dd>
                  <dt>Trace Agent</dt><dd>{saved?.traceAgent?.email || '—'}</dd>
                  <dt>CC</dt><dd>{list(saved?.cc)}</dd>
                  <dt>Last change</dt><dd className="mb-0">{saved?.revision ? `Revision ${saved.revision} · ${formatDate(saved.updatedAt)} by ${saved.updatedBy?.email || 'administrator'}` : '—'}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>}

      {/* 4. Overview, monitoring and history */}
      <div className="card">
        <div className="card-body">
          <Tabs activeKey={tab} onSelect={(key) => setTab(key)} className="mb-3" id="email-config-tabs">
            <Tab eventKey="coverage" title={`Coverage${selectedModule ? ` · ${activeCount}/${coveredCompanies.length} active` : ''}`}>
              <p className="ec-hint">Companies using {selectedModule?.label || 'this module'} and who receives their notifications.</p>
              <div className="table-responsive">
                <table className="table align-middle mb-0"><thead><tr><th>Company</th><th>Status</th><th>Supervisor</th><th>Trace Agent</th><th>CC</th></tr></thead><tbody>
                  {coveredCompanies.map((company) => {
                    const config = configFor(company.id);
                    const current = String(company.id) === String(companyId);
                    return <tr key={company.id} className={current ? 'ec-current' : ''}><td className="fw-semibold">{company.name}</td><td><StatusPill config={config} /></td><td>{config?.supervisor?.email || '—'}</td><td>{config?.traceAgent?.email || '—'}</td><td>{list(config?.cc)}</td></tr>;
                  })}
                  {!coveredCompanies.length && <tr><td colSpan="5"><Empty>No companies for this module in {country}.</Empty></td></tr>}
                </tbody></table>
              </div>
            </Tab>
            <Tab eventKey="deliveries" title="Delivery log">
              <p className="ec-hint">Recent notification emails and whether they were delivered.</p>
              {loadingDeliveries ? <Empty>Loading email delivery history…</Empty> : !deliveries.length ? <Empty>No delivery events recorded.</Empty> : <div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>Status</th><th>Module</th><th>Company</th><th>Event</th><th>Details</th><th>Updated</th></tr></thead><tbody>
                {deliveryRows.map((entry) => <tr key={entry.id}><td><span className={`badge ${DELIVERY_BADGE[entry.status] || 'bg-secondary'}`}>{entry.status || 'unknown'}</span></td><td>{moduleLabel(entry.module)}</td><td>{entry.companyName || entry.companyId || '—'}</td><td className="text-break">{entry.eventId || '—'}</td><td className="text-break">{entry.reason || '—'}</td><td className="text-nowrap">{formatDate(entry.updatedAt || entry.sentAt)}</td></tr>)}
              </tbody></table></div>}
              {!loadingDeliveries && deliveries.length > 0 && <TablePager total={deliveries.length} page={deliveryPage} pageSize={deliveryPageSize} onPage={setDeliveryPage} onPageSize={(size) => { setDeliveryPageSize(size); setDeliveryPage(1); }} />}
            </Tab>
            <Tab eventKey="history" title="Change history" disabled={!selectedModule}>
              <p className="ec-hint">Changes to the {selectedModule?.label} recipients of {selectedCompany?.name}.</p>
              {loadingAudit ? <Empty>Loading configuration history…</Empty> : !audit.length ? <Empty>No configuration changes recorded.</Empty> : <div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>Action</th><th>Previous assignments</th><th>New assignments</th><th>Changed by</th><th>When</th></tr></thead><tbody>
                {audit.map((entry) => <tr key={entry.id}><td className="text-nowrap">{entry.action} · rev {entry.revision}</td><td>{describeAssignment(entry.previous)}</td><td>{describeAssignment(entry.next)}</td><td>{entry.actor?.email || 'administrator'}</td><td className="text-nowrap">{formatDate(entry.createdAt)}</td></tr>)}
              </tbody></table></div>}
            </Tab>
          </Tabs>
        </div>
      </div>
    </>}
  </div>;
};

export default EmailConfiguration;
