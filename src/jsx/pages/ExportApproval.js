import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { toast } from 'react-toastify';
import api from '../../services/ApprovalApi';
import { ReplaceFileButton, useStoredFile } from '../components/SupervisorEdit';
import { isSupervisor } from '../../services/reviewAccess';
import BusyLabel from '../components/BusyLabel';
import { tr } from './ApprovalTranslation';

// Export review inside the Approvals page: the export data and each document are approved or
// disapproved one by one (the same item review as the export page), without leaving Approvals.

const PENDING = ['Pending Approval', 'Pending Reapproval'];
const QUICK_REASONS = ['Document missing', 'Photo unclear', 'Weight does not match', 'Wrong document uploaded'];
const statusClass = (status) => String(status || '').toLowerCase().replace(/\s+/g, '-');
const shown = (value) => (value === null || value === undefined || value === '' || typeof value === 'object' ? null : String(value));
const errorText = (error, fallback) => error?.response?.data?.message || tr(fallback);
const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;

const Icon = ({ path, size = 16 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
const CHECK = 'M5 12l5 5L20 7';
const CROSS = 'M6 6l12 12M18 6L6 18';
const BACK = 'M15 18l-6-6 6-6';
const DOC = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5';
const DATA = 'M4 6h16M4 12h16M4 18h10';

// A document that was never uploaded shows as Missing, like on the export page.
const StatusChip = ({ status }) => <span className={`aw-status ${statusClass(status)}`}>{tr(status === 'Not Uploaded' ? 'Missing' : status)}</span>;
// The Note column holds text, not a file: it cannot be uploaded here.
const uploadable = (item) => item.key !== 'data' && item.key !== 'note';

function FilePreview({ platform, recordId, item, value }) {
  const state = useStoredFile(platform, 'export', recordId, item.label, true);
  const href = state.url || state.driveUrl;
  if (state.loading) return <div className="aw-xp-preview"><Spinner animation="border" size="sm" /></div>;
  if (state.error) return <div className="aw-xp-preview aw-muted">{tr('Could not load the file')}</div>;
  if (state.url && IMAGE.test(value)) return <div className="aw-xp-preview"><a href={state.url} target="_blank" rel="noreferrer"><img src={state.url} alt={item.label} /></a></div>;
  if (state.driveUrl) return <div className="aw-xp-preview"><iframe title={item.label} src={state.driveUrl} /></div>;
  if (state.url && /\.pdf$/i.test(value)) return <div className="aw-xp-preview aw-xp-pdf">
    <iframe title={item.label} src={state.url} />
    <a href={state.url} target="_blank" rel="noreferrer">{tr('Open in a new tab')}</a>
  </div>;
  return <div className="aw-xp-preview">{href ? <a href={href} target="_blank" rel="noreferrer">{tr('Open document')}</a> : <span className="aw-muted">{String(value).split('/').pop()}</span>}</div>;
}

// One reviewable item: the export data or one document.
function ReviewItem({ item, canReview, busy, onDecide, children, preview, compact = false }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const pending = PENDING.includes(item.status);
  const saving = busy?.key === item.key;
  const reject = async (event) => {
    event.preventDefault();
    if (reason.trim() && await onDecide(item, 'reject', reason.trim())) { setRejecting(false); setReason(''); }
  };
  return <div className={`aw-xp-item ${pending ? 'is-pending' : ''} ${compact ? 'is-compact' : ''} ${statusClass(item.status)}`}>
    <div className="aw-xp-item-head">
      <div className="aw-xp-item-title">
        <strong>{tr(item.label)}</strong>
        {item.required && <span className="aw-xp-required">{tr('Required')}</span>}
      </div>
      <div className="aw-xp-item-side">
        {preview}
        <StatusChip status={item.status} />
      </div>
    </div>
    {children}
    {pending && canReview && !rejecting && <div className="aw-xp-decide">
      <Button size="sm" variant="" className="aw-btn aw-btn-success" disabled={Boolean(busy)} onClick={() => onDecide(item, 'approve')}>
        <BusyLabel busy={saving && busy.decision === 'approve'} busyText={tr('Approving…')}><Icon path={CHECK} /> {tr('Approve')}</BusyLabel>
      </Button>
      <Button size="sm" variant="" className="aw-btn aw-btn-danger" disabled={Boolean(busy)} onClick={() => setRejecting(true)}><Icon path={CROSS} /> {tr('Disapprove')}</Button>
    </div>}
    {rejecting && <form className="aw-xp-reject" onSubmit={reject}>
      <div className="aw-chips">{QUICK_REASONS.map((label) => { const text = tr(label); return <button key={label} type="button" onClick={() => setReason((r) => (r.trim() ? `${r.trim()}\n${text}.` : `${text}.`))}>+ {text}</button>; })}</div>
      <Form.Label htmlFor={`aw-xp-reason-${item.key}`}>{tr('Reason (required)')}</Form.Label>
      <Form.Control id={`aw-xp-reason-${item.key}`} as="textarea" rows={3} maxLength={4000} autoFocus value={reason} disabled={Boolean(busy)} onChange={(e) => setReason(e.target.value)} />
      <div className="aw-xp-decide">
        <Button size="sm" variant="" className="aw-btn aw-btn-ghost" disabled={Boolean(busy)} onClick={() => { setRejecting(false); setReason(''); }}>{tr('Cancel')}</Button>
        <Button size="sm" type="submit" variant="" className="aw-btn aw-btn-danger" disabled={Boolean(busy) || !reason.trim()}>
          <BusyLabel busy={saving && busy.decision === 'reject'} busyText={tr('Disapproving…')}>{tr('Disapprove and notify')}</BusyLabel>
        </Button>
      </div>
    </form>}
  </div>;
}

function DocumentItem({ platform, recordId, item, value, canReview, canUpload, busy, onDecide, onUploaded }) {
  const [open, setOpen] = useState(false);
  const uploaded = item.status !== 'Not Uploaded';
  // Supervisors upload a missing document, or replace one, the same way as on the export page.
  const fileButton = canUpload && uploadable(item)
    ? <ReplaceFileButton platform={platform} moduleKey="export" recordId={recordId} column={item.label} label={tr(item.label)}
      kind={item.key === 'picture' ? 'image' : 'document'} hasFile={uploaded} className="aw-xp-file-btn" contentClassName="aw-modal" onSaved={onUploaded} />
    : null;
  const preview = <>
    {uploaded && value && <button type="button" className="aw-xp-view" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? tr('Hide') : tr('View')}</button>}
    {fileButton}
  </>;
  return <ReviewItem item={item} canReview={canReview} busy={busy} onDecide={onDecide} preview={preview} compact={!uploaded}>
    {open && <FilePreview platform={platform} recordId={recordId} item={item} value={value} />}
  </ReviewItem>;
}

export default function ExportApproval({ platform = '3ts', row, companyName, onClose, onSettled, onChanged }) {
  const id = row.record_id;
  const [review, setReview] = useState(null);
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const reviewPath = `export-review/3ts/${encodeURIComponent(id)}`;
  const top = useRef(null);

  // The review opens below the filters: bring it into view.
  useEffect(() => { top.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }, [id]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setFailed(false);
    const recordPath = `approval-workflow/${platform}/export/${encodeURIComponent(id)}`;
    try {
      const [reviewRes, recordRes, formRes] = await Promise.all([
        api.get(reviewPath),
        api.get(recordPath).catch(() => null),
        api.get(`${recordPath}/edit-form`).catch(() => null),
      ]);
      setReview(reviewRes.data);
      setRecord(recordRes?.data?.approval || null);
      setForm(formRes?.data?.form || null);
    } catch (error) {
      setFailed(true);
      toast.error(errorText(error, 'Unable to load export review.'));
    } finally { setLoading(false); }
  }, [platform, id, reviewPath]);

  useEffect(() => { load(); }, [load]);

  const decide = async (item, decision, reason = '') => {
    setBusy({ key: item.key, decision });
    try {
      const { data } = await api.patch(reviewPath, { item: item.key, version: item.version, decision, reason });
      setReview(data);
      toast.success(decision === 'approve' ? tr('{item} approved.', { item: tr(item.label) }) : tr('{item} disapproved.', { item: tr(item.label) }));
      if (data.notification && !data.notification.sent && !data.notification.queued) toast.warn(tr('Check Email Delivery Monitoring for the notification result.'));
      if (data.overall !== 'Pending Approval') onSettled?.(row, data.overall);
      return true;
    } catch (error) {
      toast.error(errorText(error, 'Unable to save the decision.'));
      if (error?.response?.status === 409) api.get(reviewPath).then(({ data }) => setReview(data)).catch(() => {});
      return false;
    } finally { setBusy(false); }
  };

  const items = review?.items || [];
  const dataItem = items.find((i) => i.key === 'data');
  const documents = items.filter((i) => i.key !== 'data');
  const uploaded = documents.filter((i) => i.status !== 'Not Uploaded');
  const missingRequired = documents.filter((i) => i.status === 'Not Uploaded' && i.required);
  // Every other missing document is listed too, so a supervisor can upload it (Note is text, not a file).
  const notUploaded = documents.filter((i) => i.status === 'Not Uploaded' && !i.required && uploadable(i));
  const canUpload = isSupervisor(JSON.parse(localStorage.getItem('_authUsr') || '{}'));
  const afterUpload = () => { load({ quiet: true }); onChanged?.(); };
  const counted = items.filter((i) => i.status !== 'Not Uploaded' || i.required);
  const approvedCount = counted.filter((i) => i.status === 'Approved').length;
  const pendingCount = counted.filter((i) => PENDING.includes(i.status)).length;
  const percent = counted.length ? Math.round((approvedCount / counted.length) * 100) : 0;

  const source = record?.record || {};
  const display = record?.displayRecord || source;
  const documentColumns = new Set(documents.map((d) => d.label));
  const fields = (form ? form.fields.map((f) => [f.name, shown(display[f.name]) ?? shown(f.value)])
    : Object.entries(display).map(([k, v]) => [k, shown(v)]))
    .filter(([k, v]) => v !== null && !documentColumns.has(k) && !/^(status|blockchain_.*|.*_status)$/i.test(k));
  const visibleFields = showAll ? fields : fields.slice(0, 12);
  const labelOf = (key) => items.find((i) => i.key === key)?.label || key;

  return <section ref={top} className="card aw-card aw-xp" aria-label={tr('Export review')}>
    <div className="card-header aw-card-header aw-xp-header">
      <div className="aw-head">
        <button type="button" className="aw-icon" aria-label={tr('Back to the list')} onClick={onClose}><Icon path={BACK} /></button>
        <div>
          <div className="aw-muted">{tr('Export')}{companyName ? ` · ${companyName}` : ''}</div>
          <h4 className="card-title mt-1">{id}</h4>
        </div>
      </div>
      {review && <StatusChip status={review.overall} />}
    </div>

    {loading && <div className="text-center py-5"><Spinner animation="border" /></div>}
    {!loading && failed && <div className="aw-empty"><strong>{tr('Unable to load export review.')}</strong>
      <Button size="sm" variant="" className="aw-btn aw-btn-outline mt-2" onClick={load}>{tr('Try again')}</Button></div>}

    {!loading && review && <div className="card-body">
      <div className="aw-xp-summary">
        <div className="aw-xp-progress">
          <div className="d-flex justify-content-between mb-2">
            <span>{tr('{done} of {n} items approved', { done: approvedCount, n: counted.length })}</span>
            <span className="aw-muted">{tr('{n} waiting for a decision', { n: pendingCount })}</span>
          </div>
          <div className="aw-xp-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={tr('Approved items')}><span style={{ width: `${percent}%` }} /></div>
        </div>
        {!review.canReview && <div className="aw-note mt-3 mb-0">{tr('Only the Export Supervisor can approve or disapprove export items.')}</div>}
        {!!missingRequired.length && <div className="aw-note aw-xp-missing mt-3 mb-0">{tr('Required documents not uploaded: {list}', { list: missingRequired.map((i) => tr(i.label)).join(', ') })}</div>}
      </div>

      <div className="aw-xp-grid">
        <div>
          <h5 className="aw-subtitle"><Icon path={DATA} /> {tr('Export data')}</h5>
          {dataItem && <ReviewItem item={dataItem} canReview={review.canReview} busy={busy} onDecide={decide}>
            {fields.length
              ? <>
                <dl className="aw-fields aw-xp-fields">{visibleFields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                {fields.length > 12 && <button type="button" className="aw-link aw-xp-more" onClick={() => setShowAll((s) => !s)}>{showAll ? tr('Show fewer fields') : tr('Show all {n} fields', { n: fields.length })}</button>}
              </>
              : <p className="aw-muted mb-0">{tr('The export fields could not be loaded.')}</p>}
          </ReviewItem>}
        </div>

        <div>
          <h5 className="aw-subtitle"><Icon path={DOC} /> {tr('Documents')} <span className="aw-muted">· {tr('{n} uploaded', { n: uploaded.length })}</span></h5>
          <div className="aw-xp-docs">
            {[...uploaded, ...missingRequired, ...notUploaded].map((item) => <DocumentItem key={item.key} platform={platform} recordId={id} item={item}
              value={source[item.label]} canReview={review.canReview} canUpload={canUpload} busy={busy} onDecide={decide} onUploaded={afterUpload} />)}
          </div>
        </div>
      </div>

      {!!review.history?.length && <div className="mt-4">
        <h5 className="aw-subtitle">{tr('History')}</h5>
        <ol className="aw-history">{review.history.slice(0, 15).map((entry, index) => <li key={index}>
          <strong>{tr(labelOf(entry.item_key))}</strong> · {tr(entry.status)} · {entry.actor || tr('System')}{entry.created_at ? ` · ${new Date(entry.created_at).toLocaleString()}` : ''}
          {entry.reason && <div className="aw-muted aw-pre">{entry.reason}</div>}
        </li>)}</ol>
      </div>}

      <div className="aw-xp-footer">
        <a className="aw-link" href={`/exports/ref~${encodeURIComponent(id)}`}>{tr('Open the full export page')}</a>
      </div>
    </div>}
  </section>;
}
