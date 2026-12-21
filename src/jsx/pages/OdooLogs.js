import React, { useCallback, useEffect, useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { toast } from 'react-toastify';
import api from '../../services/ApprovalApi';
import { isSupervisor } from '../../services/reviewAccess';
import { getLanguage } from './ApprovalTranslation';
import './ApprovalWorkflow.css';
import './OdooLogs.css';

// Odoo Logs for supervisors: every purchase and blend sent to Odoo, sent or failed, with the reason
// and whether the company's supervisor was emailed. A failed record can be sent again after correction.

const FR = {
  'Odoo Logs': 'Journaux Odoo',
  'Purchases and blends sent to Odoo by the connector, for the companies you supervise.': 'Achats et mélanges envoyés à Odoo par le connecteur, pour les sociétés que vous supervisez.',
  'Loading the Odoo logs…': 'Chargement des journaux Odoo…',
  'Total': 'Total', 'Sent': 'Envoyés', 'Failed': 'Échoués', 'Waiting': 'En attente', 'Emails sent': 'E-mails envoyés',
  'All types': 'Tous les types', 'Purchase': 'Achat', 'Blending': 'Mélange',
  'All statuses': 'Tous les statuts', 'Skipped': 'Ignorés', 'All companies': 'Toutes les sociétés',
  'Search lot, record ID, error or company': 'Rechercher lot, ID, erreur ou société',
  'From': 'Du', 'To': 'Au', 'Refresh': 'Actualiser', 'Clear': 'Effacer',
  'When': 'Quand', 'Type': 'Type', 'Lot / Record': 'Lot / Enregistrement', 'Company': 'Société', 'Status': 'Statut',
  'In Odoo': 'Dans Odoo', 'Reason': 'Raison', 'Email': 'E-mail', 'Action': 'Action',
  'Retry': 'Réessayer', 'Queued again: it will be sent within a few minutes.': 'Remis en file : il sera envoyé dans quelques minutes.',
  'No Odoo submissions match these filters.': 'Aucun envoi Odoo ne correspond à ces filtres.',
  'Supervisor access required': 'Accès superviseur requis',
  'Only users with the supervisor role can open the Odoo Logs.': 'Seuls les utilisateurs ayant le rôle superviseur peuvent ouvrir les journaux Odoo.',
  'Unable to load the Odoo logs.': 'Impossible de charger les journaux Odoo.', 'Unable to retry.': 'Impossible de réessayer.',
  'Page {page} of {pages} · {total} records': 'Page {page} sur {pages} · {total} enregistrements', 'Previous': 'Précédent', 'Next': 'Suivant',
  'sent': 'envoyé', 'failed': 'échoué', 'pending': 'en attente', 'running': 'en cours', 'skipped': 'ignoré',
  'Not sent': 'Non envoyé', 'No supervisor email': 'Pas d’e-mail superviseur', 'Not needed': 'Non requis',
  'attempt': 'tentative', 'attempts': 'tentatives', 'Next try': 'Prochain essai', 'Odoo message': 'Message Odoo',
};
const t = (text, values) => {
  const base = getLanguage() === 'fr' && FR[text] ? FR[text] : text;
  return values ? base.replace(/\{(\w+)\}/g, (m, k) => (values[k] ?? m)) : base;
};

const PAGE_SIZE = 20;
const EMPTY = { logs: [], total: 0, page: 1, pages: 1, summary: { total: 0, sent: 0, failed: 0, pending: 0, skipped: 0, notified: 0 }, companies: [] };
const when = (value) => (value ? new Date(value).toLocaleString(getLanguage() === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const errorText = (error, fallback) => error?.response?.data?.message || t(fallback);

function initialFilters() {
  const params = new URLSearchParams(window.location.search);
  return { type: params.get('type') || '', status: params.get('status') || '', companyId: '', search: params.get('search') || '', from: '', to: '' };
}

const StatusBadge = ({ status }) => <span className={`ol-badge ol-${status}`}>{t(status)}</span>;

function EmailCell({ log }) {
  if (log.status !== 'failed') return <span className="aw-muted">—</span>;
  const n = log.notification;
  if (!n) return <span className="aw-muted">{t('Not sent')}</span>;
  if (n.status === 'sent') return <span className="ol-badge ol-sent" title={when(n.at)}>{t('sent')}</span>;
  if (n.status === 'skipped') return <span className="ol-badge ol-skipped" title={n.error || ''}>{t('No supervisor email')}</span>;
  return <span className="ol-badge ol-failed" title={n.error || ''}>{t('failed')}</span>;
}

function ReasonCell({ log }) {
  const [open, setOpen] = useState(false);
  if (log.status === 'sent') return <span className="aw-muted">—</span>;
  if (!log.errorCode) return log.nextAttemptAt ? <span className="aw-muted">{t('Next try')}: {when(log.nextAttemptAt)}</span> : <span className="aw-muted">—</span>;
  return <div className="ol-reason">
    <code>{log.errorCode}</code>
    {log.reason && <div>{log.reason}</div>}
    {log.errorMessage && <button type="button" className="ol-link" onClick={() => setOpen(!open)}>{t('Odoo message')} {open ? '▴' : '▾'}</button>}
    {open && <div className="ol-message">{log.errorMessage}</div>}
    {log.nextAttemptAt && <div className="aw-muted">{t('Next try')}: {when(log.nextAttemptAt)}</div>}
  </div>;
}

// Loading skeleton: grey shapes where the numbers and rows will appear. Screen readers hear the loading text.
const Bone = ({ w = '100%', h = '.85rem', className = '' }) => <span className={`ol-bone ${className}`} style={{ width: w, height: h }} />;
const SKELETON_ROWS = 8;
const SkeletonRows = () => Array.from({ length: SKELETON_ROWS }, (_, r) => <tr key={r} className="ol-skeleton-row" aria-hidden="true">
  <td><Bone w="7rem" /></td>
  <td><Bone w="4.5rem" /></td>
  <td><Bone w={`${6 + (r % 3)}rem`} /><Bone w="4rem" h=".7rem" className="mt-1" /></td>
  <td><Bone w={`${5 + ((r * 3) % 4)}rem`} /></td>
  <td><Bone w="3.8rem" h="1.3rem" className="ol-bone-pill" /><Bone w="3.5rem" h=".7rem" className="mt-1" /></td>
  <td><Bone w="5rem" /></td>
  <td><Bone w={`${70 + ((r * 11) % 30)}%`} /><Bone w="45%" h=".7rem" className="mt-1" /></td>
  <td><Bone w="4rem" /></td>
  <td><Bone w="3.5rem" h="1.6rem" /></td>
</tr>);

export default function OdooLogs() {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState('');
  const supervisor = isSupervisor(JSON.parse(localStorage.getItem('_authUsr') || '{}'));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { ...filters, page, pageSize: PAGE_SIZE };
      Object.keys(params).forEach((key) => { if (params[key] === '') delete params[key]; });
      const response = await api.get('/odoo-sync/logs', { params });
      setData({ ...EMPTY, ...response.data });
    } catch (error) {
      setData(EMPTY);
      toast.error(errorText(error, 'Unable to load the Odoo logs.'));
    } finally { setLoading(false); }
  }, [filters, page]);

  useEffect(() => {
    if (!supervisor) return undefined;
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load, supervisor]);

  const change = (key) => (event) => { setPage(1); setFilters((current) => ({ ...current, [key]: event.target.value })); };
  const showStatus = (status) => { setPage(1); setFilters((current) => ({ ...current, status: current.status === status ? '' : status })); };

  const retry = async (log) => {
    setRetrying(`${log.type}:${log.recordId}`);
    try {
      await api.post(`/odoo-sync/${log.type}/${encodeURIComponent(log.recordId)}/retry`);
      toast.success(`${log.lotNumber || log.recordId}: ${t('Queued again: it will be sent within a few minutes.')}`);
      await load();
    } catch (error) { toast.error(errorText(error, 'Unable to retry.')); }
    finally { setRetrying(''); }
  };

  if (!supervisor) {
    return <div className="container-fluid aw-page"><section className="card aw-card"><div className="card-body">
      <h4 className="card-title">{t('Supervisor access required')}</h4><p className="mb-0">{t('Only users with the supervisor role can open the Odoo Logs.')}</p>
    </div></section></div>;
  }

  const s = data.summary;
  const tiles = [
    { key: '', label: 'Total', value: s.total },
    { key: 'sent', label: 'Sent', value: s.sent, tone: 'ok' },
    { key: 'failed', label: 'Failed', value: s.failed, tone: 'bad' },
    { key: 'pending', label: 'Waiting', value: s.pending, tone: 'warn' },
    { key: 'skipped', label: 'Skipped', value: s.skipped },
  ];

  return <div className="container-fluid aw-page ol-page">
    <div className="ol-title">
      <div><h3 className="mb-1">{t('Odoo Logs')}</h3><p className="aw-muted mb-0">{t('Purchases and blends sent to Odoo by the connector, for the companies you supervise.')}</p></div>
      <Button variant="primary" size="sm" onClick={load} disabled={loading}>{loading ? <Spinner size="sm" animation="border" /> : t('Refresh')}</Button>
    </div>

    <div className="ol-tiles">
      {tiles.map((tile) => <button type="button" key={tile.label} onClick={() => showStatus(tile.key)}
        className={`ol-tile ${tile.tone ? `ol-tile-${tile.tone}` : ''} ${filters.status === tile.key ? 'ol-tile-active' : ''}`}>
        <span className="ol-tile-value">{loading ? <Bone w="2.6rem" h="1.7rem" /> : tile.value}</span><span className="ol-tile-label">{t(tile.label)}</span>
      </button>)}
      <div className="ol-tile ol-tile-static"><span className="ol-tile-value">{loading ? <Bone w="2.6rem" h="1.7rem" /> : s.notified}</span><span className="ol-tile-label">{t('Emails sent')}</span></div>
    </div>

    <section className="card aw-card">
      <div className="card-body ol-filters">
        <Form.Select size="sm" value={filters.type} onChange={change('type')}>
          <option value="">{t('All types')}</option><option value="purchase">{t('Purchase')}</option><option value="blending">{t('Blending')}</option>
        </Form.Select>
        <Form.Select size="sm" value={filters.status} onChange={change('status')}>
          <option value="">{t('All statuses')}</option><option value="sent">{t('Sent')}</option><option value="failed">{t('Failed')}</option>
          <option value="pending">{t('Waiting')}</option><option value="skipped">{t('Skipped')}</option>
        </Form.Select>
        <Form.Select size="sm" value={filters.companyId} onChange={change('companyId')}>
          <option value="">{t('All companies')}</option>
          {data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
        </Form.Select>
        <Form.Control size="sm" className="ol-search" placeholder={t('Search lot, record ID, error or company')} value={filters.search} onChange={change('search')} />
        <label className="ol-date">{t('From')}<Form.Control size="sm" type="date" value={filters.from} onChange={change('from')} /></label>
        <label className="ol-date">{t('To')}<Form.Control size="sm" type="date" value={filters.to} onChange={change('to')} /></label>
        <Button size="sm" variant="outline-secondary" onClick={() => { setPage(1); setFilters({ type: '', status: '', companyId: '', search: '', from: '', to: '' }); }}>{t('Clear')}</Button>
      </div>

      <div className="table-responsive" aria-busy={loading}>
        {loading && <span className="visually-hidden" role="status">{t('Loading the Odoo logs…')}</span>}
        <table className="table ol-table mb-0">
          <thead><tr>
            <th>{t('When')}</th><th>{t('Type')}</th><th>{t('Lot / Record')}</th><th>{t('Company')}</th><th>{t('Status')}</th>
            <th>{t('In Odoo')}</th><th>{t('Reason')}</th><th>{t('Email')}</th><th>{t('Action')}</th>
          </tr></thead>
          <tbody>
            {!loading && !data.logs.length && <tr><td colSpan={9} className="text-center aw-muted py-4">{t('No Odoo submissions match these filters.')}</td></tr>}
            {loading ? <SkeletonRows /> : data.logs.map((log) => {
              const key = `${log.type}:${log.recordId}`;
              return <tr key={key} className={log.status === 'failed' ? 'ol-row-failed' : ''}>
                <td className="text-nowrap">{when(log.sentAt || log.updatedAt)}</td>
                <td>{t(log.type === 'purchase' ? 'Purchase' : 'Blending')}</td>
                <td><div className="fw-semibold">{log.lotNumber || '—'}</div><div className="aw-muted small">{log.recordId}</div></td>
                <td>{log.companyName || '—'}</td>
                <td><StatusBadge status={log.status} /><div className="aw-muted small">{log.attempts} {t(log.attempts === 1 ? 'attempt' : 'attempts')}</div></td>
                <td>{log.odooReference || '—'}</td>
                <td><ReasonCell log={log} /></td>
                <td><EmailCell log={log} /></td>
                <td>{['failed', 'skipped'].includes(log.status) && <Button size="sm" variant="outline-primary" disabled={retrying === key} onClick={() => retry(log)}>
                  {retrying === key ? <Spinner size="sm" animation="border" /> : t('Retry')}</Button>}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>

      <div className="card-body ol-pager">
        <span className="aw-muted">{loading ? <Bone w="11rem" /> : t('Page {page} of {pages} · {total} records', { page: data.page, pages: data.pages, total: data.total })}</span>
        <div>
          <Button size="sm" variant="outline-secondary" disabled={loading || data.page <= 1} onClick={() => setPage(data.page - 1)}>{t('Previous')}</Button>{' '}
          <Button size="sm" variant="outline-secondary" disabled={loading || data.page >= data.pages} onClick={() => setPage(data.page + 1)}>{t('Next')}</Button>
        </div>
      </div>
    </section>
  </div>;
}
