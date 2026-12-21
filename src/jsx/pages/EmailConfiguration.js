import React, { useEffect, useRef, useState } from 'react';
import { Button, Form, Pagination, Tab, Tabs } from 'react-bootstrap';
import { toast } from 'react-toastify';
import settingsApi from '../../services/ApprovalApi';
import './EmailConfiguration.css';
import { t, locale } from './EmailConfigurationTranslation';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emptyForm = () => ({ supervisors: [], traceAgents: [], cc: [], enabled: true });
// Several Supervisors and Trace Agents per company; older configurations only have the single-person field.
const peopleOf = (config, role) => {
  const many = config?.[`${role}s`];
  return (Array.isArray(many) && many.length ? many : [config?.[role]]).filter((person) => person?.email);
};
const emailsOf = (config, role) => list(peopleOf(config, role).map((person) => person.email));
const personLabel = (person) => (person?.name ? `${person.name} <${person.email}>` : person?.email || '');
const formatDate = (value) => (value ? new Date(value).toLocaleString(locale()) : '—');
const list = (items) => (items || []).join(', ') || '—';
const describeAssignment = (entry) => (entry ? t('Supervisors: {s} · Trace Agents: {t} · CC: {cc}', { s: emailsOf(entry, 'supervisor'), t: emailsOf(entry, 'traceAgent'), cc: list(entry.cc) }) : '—');
const initials = (person) => (person.name || person.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

const statusOf = (config) => (!config ? { tone: 'none', label: 'Not configured' } : config.enabled === false ? { tone: 'disabled', label: 'Disabled' } : { tone: 'active', label: 'Active' });
const StatusPill = ({ config }) => { const status = statusOf(config); return <span className={`ec-status ${status.tone}`}>{t(status.label)}</span>; };
const DELIVERY_BADGE = { sent: 'bg-success', failed: 'bg-danger', pending: 'bg-warning text-dark', sending: 'bg-warning text-dark' };

// A recipient list: search dashboard users as the administrator types and pick one, or type an address and
// press Enter or Add. Each added person shows as a chip that can be removed.
const PeoplePicker = ({ id, label, help, query, setQuery, people, disabled, onAdd, onRemove }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const type = (value) => {
    setQuery(value);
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
  const add = (person) => { if (onAdd(person)) { setQuery(''); setSuggestions([]); setOpen(false); } };
  const addTyped = () => add({ uid: '', name: '', email: query.trim() });

  return <div className="ec-picker">
    <Form.Label htmlFor={id} className="fw-semibold">{label}</Form.Label>
    <div className="input-group">
      <Form.Control id={id} type="text" autoComplete="off" value={query} disabled={disabled} placeholder={t('Search by name or email, or type an address')}
        onFocus={() => suggestions.length && setOpen(true)} onBlur={() => setOpen(false)} onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTyped(); } }} />
      <Button variant="outline-primary" disabled={disabled || !query.trim()} onClick={addTyped}>{t('Add')}</Button>
    </div>
    {open && suggestions.length > 0 && <div className="list-group shadow ec-suggestions">
      {suggestions.map((candidate) => <button type="button" key={candidate.uid} className="list-group-item list-group-item-action" onMouseDown={(event) => event.preventDefault()} onClick={() => add({ uid: candidate.uid, name: candidate.name, email: candidate.email })}>
        <strong>{candidate.name || candidate.email}</strong><span className="d-block small text-muted">{candidate.email}{candidate.company ? ` · ${candidate.company}` : ''}</span>
      </button>)}
    </div>}
    {!people.length ? <span className="ec-hint d-block mt-2">{t('Nobody added yet.')}</span>
      : <div className="ec-chips mt-2">{people.map((person) => <span key={person.email} className="ec-chip" title={person.email}>
        <span className="ec-avatar">{initials(person)}</span>{personLabel(person)}
        <button type="button" aria-label={t('Remove {email}', { email: person.email })} disabled={disabled} onClick={() => onRemove(person.email)}>×</button>
      </span>)}</div>}
    {help && <Form.Text muted className="d-block">{help}</Form.Text>}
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
      <Form.Label htmlFor="delivery-page-size" className="mb-0">{t('Rows per page')}</Form.Label>
      <Form.Select id="delivery-page-size" size="sm" style={{ width: 'auto' }} value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
        {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </Form.Select>
      <span>{t('Showing {from}–{to} of {total}', { from: (page - 1) * pageSize + 1, to: Math.min(page * pageSize, total), total })}</span>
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

// Loading skeletons: grey shapes in the page's layout, so the page does not jump when the data arrives.
// Screen readers hear the loading text instead of the shapes.
const Bone = ({ w = '100%', h = '.9rem', round, className = '' }) => <span className={`ec-bone${round ? ' round' : ''} ${className}`} style={{ width: w, height: h }} />;
const FieldSkeleton = ({ w = '40%' }) => <div><Bone w={w} h=".8rem" className="mb-2" /><Bone h="2.4rem" /></div>;
const TableSkeleton = ({ label, rows = 5, cols = 5 }) => <div role="status" aria-busy="true">
  <span className="visually-hidden">{label}</span>
  <table className="table mb-0 ec-skeleton-table" aria-hidden="true"><thead><tr>{Array.from({ length: cols }, (_, i) => <th key={i}><Bone w="60%" h=".7rem" /></th>)}</tr></thead>
    <tbody>{Array.from({ length: rows }, (_, r) => <tr key={r}>{Array.from({ length: cols }, (_, c) => <td key={c}><Bone w={`${55 + ((r * 7 + c * 13) % 40)}%`} /></td>)}</tr>)}</tbody></table>
</div>;
const PageSkeleton = ({ label }) => <div role="status" aria-busy="true">
  <span className="visually-hidden">{label}</span>
  <div aria-hidden="true">
    <div className="card"><div className="card-body"><div className="row g-3">
      <div className="col-md-5"><FieldSkeleton w="25%" /><Bone w="35%" h=".7rem" className="mt-2" /></div>
      <div className="col-md-4"><FieldSkeleton w="25%" /></div>
    </div></div></div>
    <div className="row">
      <div className="col-xl-8"><div className="card">
        <div className="card-header"><Bone w="45%" h="1.1rem" /><Bone w="5rem" h="1.4rem" round /></div>
        <div className="card-body"><div className="row g-4">
          {[0, 1].map((i) => <div key={i} className="col-md-6"><FieldSkeleton w="50%" /><div className="d-flex gap-2 mt-2"><Bone w="9rem" h="1.6rem" round /><Bone w="7rem" h="1.6rem" round /></div><Bone w="85%" h=".7rem" className="mt-2" /></div>)}
          <div className="col-12"><FieldSkeleton w="15%" /></div>
        </div></div>
        <div className="card-footer"><Bone w="40%" /><Bone w="10rem" h="2.3rem" /></div>
      </div></div>
      <div className="col-xl-4"><div className="card">
        <div className="card-header"><Bone w="55%" h="1.1rem" /></div>
        <div className="card-body">{[0, 1, 2, 3].map((i) => <div key={i} className="mb-3"><Bone w="30%" h=".65rem" className="mb-1" /><Bone w={`${60 + i * 8}%`} /></div>)}</div>
      </div></div>
    </div>
    <div className="card"><div className="card-body">
      <div className="d-flex gap-3 mb-3">{['8rem', '7rem', '8rem'].map((w, i) => <Bone key={i} w={w} h="1.8rem" />)}</div>
      <TableSkeleton rows={4} cols={5} />
    </div></div>
  </div>
</div>;

// Supervisors, Trace Agents and CC fields of the company configuration form.
const RecipientFields = ({ prefix, form, setForm, supervisorQuery, setSupervisorQuery, traceAgentQuery, setTraceAgentQuery, ccEntry, setCcEntry, saving }) => {
  const allEmails = [...form.supervisors, ...form.traceAgents].map((person) => person.email).concat(form.cc).map((item) => item.toLowerCase());
  const roleHandlers = (field, title) => ({
    onAdd: (person) => {
      const email = String(person.email || '').trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) { toast.error(t(`Enter or select a valid ${title} email.`)); return false; }
      if (allEmails.includes(email)) { toast.error(t('This address is already in the configuration.')); return false; }
      setForm((current) => ({ ...current, [field]: [...current[field], { ...person, email }] }));
      return true;
    },
    onRemove: (email) => setForm((current) => ({ ...current, [field]: current[field].filter((person) => person.email !== email) })),
  });
  const addCc = () => {
    const email = ccEntry.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) { toast.error(t('Enter a valid CC email address.')); return; }
    if (allEmails.includes(email)) { toast.error(t('This address is already in the configuration.')); return; }
    setForm((current) => ({ ...current, cc: [...current.cc, email] }));
    setCcEntry('');
  };
  return <div className="row g-4">
    <div className="col-md-6">
      <PeoplePicker id={`${prefix}supervisor-email`} label={t('Supervisor Emails')} help={t('Each Supervisor receives every new submission and can approve or disapprove it.')} query={supervisorQuery} setQuery={setSupervisorQuery} people={form.supervisors} disabled={saving} {...roleHandlers('supervisors', 'Supervisor')} />
    </div>
    <div className="col-md-6">
      <PeoplePicker id={`${prefix}trace-agent-email`} label={t('Responsible Trace Agent Emails')} help={t('Each Trace Agent receives the outcome when submitted data is approved or disapproved.')} query={traceAgentQuery} setQuery={setTraceAgentQuery} people={form.traceAgents} disabled={saving} {...roleHandlers('traceAgents', 'Trace Agent')} />
    </div>
    <div className="col-12">
      <Form.Label htmlFor={`${prefix}cc-email`} className="fw-semibold">{t('CC Emails')}</Form.Label>
      <div className="input-group mb-2" style={{ maxWidth: 520 }}>
        <Form.Control id={`${prefix}cc-email`} type="email" value={ccEntry} disabled={saving} placeholder="name@example.com" onChange={(event) => setCcEntry(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCc(); } }} />
        <Button variant="outline-primary" disabled={saving} onClick={addCc}>{t('Add')}</Button>
      </div>
      {!form.cc.length ? <span className="ec-hint">{t('No CC recipients. Press Enter or Add to include an address.')}</span>
        : <div className="ec-chips">{form.cc.map((email) => <span key={email} className="ec-chip">{email}<button type="button" aria-label={t('Remove {email}', { email })} disabled={saving} onClick={() => setForm((current) => ({ ...current, cc: current.cc.filter((item) => item !== email) }))}>×</button></span>)}</div>}
    </div>
  </div>;
};

const EmailConfiguration = ({ country }) => {
  const dashboard = localStorage.getItem('_dash') === '3ts' ? '3ts' : 'gold';
  const user = JSON.parse(localStorage.getItem('_authUsr') || '{}');
  const isAdmin = user.type === 'minexx';
  const [catalog, setCatalog] = useState(null);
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
      .catch((error) => toast.error(error.response?.data?.message || t('Unable to load email delivery history.')))
      .finally(() => setLoadingDeliveries(false));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setLoading(true);
    setCatalog(null);
    settingsApi.get('email-configurations/catalog', { params: { country, dashboard } }).then(({ data }) => {
      if (!active) return;
      setCatalog(data);
      setConfigurations(data.configurations);
      setCompanyId(data.companies[0]?.id || '');
      setModuleKey(data.companies[0]?.modules[0]?.key || '');
    }).catch(error => {
      if (active) toast.error(error.response?.data?.message || t('Unable to load company modules.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAdmin, country, dashboard]);

  const selectCompany = id => {
    setCompanyId(id);
    setModuleKey(companies.find(item => item.id === id)?.modules[0]?.key || '');
    setCcEntry('');
  };

  useEffect(() => {
    if (saved) {
      setForm({ supervisors: peopleOf(saved, 'supervisor'), traceAgents: peopleOf(saved, 'traceAgent'), cc: saved.cc || [], enabled: saved.enabled !== false });
    } else {
      setForm(emptyForm());
    }
    setSupervisorQuery('');
    setTraceAgentQuery('');
    setAudit([]);
  }, [moduleKey, platform, companyId, saved]);

  // The change history follows the selected company and module while its tab is open.
  useEffect(() => {
    if (tab !== 'history' || !companyId || !moduleKey || !platform) return undefined;
    let active = true;
    setLoadingAudit(true);
    settingsApi.get(`${configurationPath}/audit`).then((response) => { if (active) setAudit(response.data.audit || []); })
      .catch((error) => { if (active) toast.error(error.response?.data?.message || t('Unable to load configuration history.')); })
      .finally(() => { if (active) setLoadingAudit(false); });
    return () => { active = false; };
  }, [tab, configurationPath, companyId, moduleKey, platform, saved?.revision]);

  const save = async () => {
    if (!selectedModule || !selectedCompany) { toast.error(t('Select a module and company.')); return; }
    if (supervisorQuery.trim() || traceAgentQuery.trim()) { toast.error(t('Press Add to include the typed Supervisor or Trace Agent, or clear the field.')); return; }
    if (!form.supervisors.length && !form.traceAgents.length) { toast.error(t('Add at least one Supervisor or Trace Agent.')); return; }
    if (form.cc.some((email) => !EMAIL_PATTERN.test(email))) { toast.error(t('Remove invalid CC email addresses before saving.')); return; }
    setSaving(true);
    try {
      const response = await settingsApi.put(configurationPath, {
        country, companyName: selectedCompany.name,
        supervisors: form.supervisors,
        traceAgents: form.traceAgents,
        // The first person also goes in the single-person fields, which an older API reads.
        supervisor: form.supervisors[0] || null,
        traceAgent: form.traceAgents[0] || null,
        cc: form.cc,
        enabled: form.enabled,
      });
      const savedConfig = response.data.configuration;
      setConfigurations((current) => [...current.filter((item) => item.id !== `${moduleKey}__${platform}__${companyId}`), { ...savedConfig, id: `${moduleKey}__${platform}__${companyId}` }]);
      toast.success(t('Company email configuration saved.'));
    } catch (error) { toast.error(error.response?.data?.message || t('Unable to save email configuration.')); }
    finally { setSaving(false); }
  };

  const removeConfiguration = async () => {
    if (!saved || !window.confirm(t('Remove the {module} email configuration for {company}?', { module: selectedModule?.label, company: selectedCompany?.name }))) return;
    setSaving(true);
    try {
      await settingsApi.delete(configurationPath);
      setConfigurations((current) => current.filter((item) => item.id !== `${moduleKey}__${platform}__${companyId}`));
      setForm(emptyForm());
      setSupervisorQuery('');
      setTraceAgentQuery('');
      toast.success(t('Company email configuration removed.'));
    } catch (error) { toast.error(error.response?.data?.message || t('Unable to remove email configuration.')); }
    finally { setSaving(false); }
  };

  if (!isAdmin) return <div className="alert alert-danger">{t('Email Configuration is available to Minexx administrators only.')}</div>;

  return <div className="email-config">
    <div className="row page-titles"><ol className="breadcrumb"><li className="breadcrumb-item">{t('Settings')}</li><li className="breadcrumb-item active">{t('Email Configuration')}</li></ol></div>

    <div className="ec-header">
      <div>
        <h2>{t('Email Configuration')}</h2>
        <p>{t('Choose who is notified when a company submits a record for a module. The Supervisor receives new submissions to review; the Trace Agent receives the approval or disapproval of submitted data; CC recipients are copied on both.')}</p>
      </div>
    </div>

    {loading ? <PageSkeleton label={t('Loading configurations…')} /> : <>
      {/* 1. What is being configured */}
      <div className="card">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-md-5">
              <Form.Label htmlFor="notification-company" className="fw-semibold">{t('Company')}</Form.Label>
              <Form.Select id="notification-company" aria-describedby="notification-company-count" disabled={saving || !companies.length} value={companyId} onChange={e => selectCompany(e.target.value)}>
                {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Form.Select>
              <span id="notification-company-count" className="ec-hint">{t(companies.length === 1 ? '{n} company in {country}' : '{n} companies in {country}', { n: companies.length, country })}</span>
            </div>
            <div className="col-md-4">
              <Form.Label htmlFor="notification-module" className="fw-semibold">{t('Module')}</Form.Label>
              <Form.Select id="notification-module" value={moduleKey} disabled={saving || !modules.length} onChange={e => setModuleKey(e.target.value)}>
                {!modules.length && <option value="">{t('No assigned modules')}</option>}
                {modules.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
              </Form.Select>
              <span className="ec-hint">&nbsp;</span>
            </div>
          </div>
        </div>
      </div>

      {!companies.length ? <div className="alert alert-info">{t('No companies are available for {country} on this platform.', { country })}</div>
        : !selectedModule ? <div className="card"><div className="card-body"><Empty>{t('Select a module to configure recipients.')}</Empty></div></div>
        : <div className="row">
          {/* 2. Who is notified */}
          <div className="col-xl-8">
            <div className="card">
              <div className="card-header">
                <h3>{t('Recipients · {company} · {module}', { company: selectedCompany.name, module: selectedModule.label })}</h3>
                <StatusPill config={saved} />
              </div>
              <div className="card-body">
                {!saved && <div className="alert alert-info py-2 small">{t('No configuration saved: submissions for this company and module are kept for review, but no email is sent until a recipient is saved.')}</div>}
                {saved?.enabled === false && <div className="alert alert-warning py-2 small">{t('This configuration is disabled: no emails are sent for this company and module.')}</div>}
                <RecipientFields prefix="" form={form} setForm={setForm} supervisorQuery={supervisorQuery} setSupervisorQuery={setSupervisorQuery}
                  traceAgentQuery={traceAgentQuery} setTraceAgentQuery={setTraceAgentQuery} ccEntry={ccEntry} setCcEntry={setCcEntry} saving={saving} />
              </div>
              <div className="card-footer">
                <Form.Check type="switch" id="configuration-enabled" label={t('Send notifications for this company and module')} checked={form.enabled} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} />
                <div className="d-flex gap-2">
                  {saved && <Button variant="outline-danger" onClick={removeConfiguration} disabled={saving}>{t('Remove')}</Button>}
                  <Button onClick={save} disabled={saving || !selectedCompany}>{saving ? t('Saving…') : t('Save configuration')}</Button>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Current state */}
          <div className="col-xl-4">
            <div className="card">
              <div className="card-header"><h3>{t('Saved configuration')}</h3></div>
              <div className="card-body">
                <strong className="d-block mb-3">{t(!saved ? 'No configuration saved' : saved.enabled === false ? 'Configuration disabled' : 'Configuration active')}</strong>
                <dl className="ec-summary mb-0">
                  <dt>{t('Supervisors')}</dt><dd>{emailsOf(saved, 'supervisor')}</dd>
                  <dt>{t('Trace Agents')}</dt><dd>{emailsOf(saved, 'traceAgent')}</dd>
                  <dt>CC</dt><dd>{list(saved?.cc)}</dd>
                  <dt>{t('Last change')}</dt><dd className="mb-0">{saved?.revision ? t('Revision {n} · {date} by {who}', { n: saved.revision, date: formatDate(saved.updatedAt), who: saved.updatedBy?.email || t('administrator') }) : '—'}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>}

      {/* 4. Overview, monitoring and history */}
      <div className="card">
        <div className="card-body">
          <Tabs activeKey={tab} onSelect={(key) => setTab(key)} className="mb-3" id="email-config-tabs">
            <Tab eventKey="coverage" title={selectedModule ? t('Coverage · {active}/{total} active', { active: activeCount, total: coveredCompanies.length }) : t('Coverage')}>
              <p className="ec-hint">{t('Companies using {module} and who receives their notifications.', { module: selectedModule?.label || t('this module') })}</p>
              <div className="table-responsive">
                <table className="table align-middle mb-0"><thead><tr><th>{t('Company')}</th><th>{t('Status')}</th><th>{t('Supervisors')}</th><th>{t('Trace Agents')}</th><th>CC</th></tr></thead><tbody>
                  {coveredCompanies.map((company) => {
                    const config = configFor(company.id);
                    const current = String(company.id) === String(companyId);
                    return <tr key={company.id} className={current ? 'ec-current' : ''}><td className="fw-semibold">{company.name}</td><td><StatusPill config={config} /></td><td>{emailsOf(config, 'supervisor')}</td><td>{emailsOf(config, 'traceAgent')}</td><td>{list(config?.cc)}</td></tr>;
                  })}
                  {!coveredCompanies.length && <tr><td colSpan="5"><Empty>{t('No companies for this module in {country}.', { country })}</Empty></td></tr>}
                </tbody></table>
              </div>
            </Tab>
            <Tab eventKey="deliveries" title={t('Delivery log')}>
              <p className="ec-hint">{t('Recent notification emails and whether they were delivered.')}</p>
              {loadingDeliveries ? <TableSkeleton label={t('Loading email delivery history…')} cols={6} /> : !deliveries.length ? <Empty>{t('No delivery events recorded.')}</Empty> : <div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>{t('Status')}</th><th>{t('Module')}</th><th>{t('Company')}</th><th>{t('Event')}</th><th>{t('Details')}</th><th>{t('Updated')}</th></tr></thead><tbody>
                {deliveryRows.map((entry) => <tr key={entry.id}><td><span className={`badge ${DELIVERY_BADGE[entry.status] || 'bg-secondary'}`}>{t(entry.status || 'unknown')}</span></td><td>{moduleLabel(entry.module)}</td><td>{entry.companyName || entry.companyId || '—'}</td><td className="text-break">{entry.eventId || '—'}</td><td className="text-break">{entry.reason || '—'}</td><td className="text-nowrap">{formatDate(entry.updatedAt || entry.sentAt)}</td></tr>)}
              </tbody></table></div>}
              {!loadingDeliveries && deliveries.length > 0 && <TablePager total={deliveries.length} page={deliveryPage} pageSize={deliveryPageSize} onPage={setDeliveryPage} onPageSize={(size) => { setDeliveryPageSize(size); setDeliveryPage(1); }} />}
            </Tab>
            <Tab eventKey="history" title={t('Change history')} disabled={!selectedModule}>
              <p className="ec-hint">{t('Changes to the {module} recipients of {company}.', { module: selectedModule?.label, company: selectedCompany?.name })}</p>
              {loadingAudit ? <TableSkeleton label={t('Loading configuration history…')} rows={3} /> : !audit.length ? <Empty>{t('No configuration changes recorded.')}</Empty> : <div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>{t('Action')}</th><th>{t('Previous assignments')}</th><th>{t('New assignments')}</th><th>{t('Changed by')}</th><th>{t('When')}</th></tr></thead><tbody>
                {audit.map((entry) => <tr key={entry.id}><td className="text-nowrap">{t(entry.action)} · rev {entry.revision}</td><td>{describeAssignment(entry.previous)}</td><td>{describeAssignment(entry.next)}</td><td>{entry.actor?.email || t('administrator')}</td><td className="text-nowrap">{formatDate(entry.createdAt)}</td></tr>)}
              </tbody></table></div>}
            </Tab>
          </Tabs>
        </div>
      </div>
    </>}
  </div>;
};

export default EmailConfiguration;
