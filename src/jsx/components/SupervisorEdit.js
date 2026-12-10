import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { toast } from 'react-toastify';
import api from '../../services/ApprovalApi';
import BusyLabel from './BusyLabel';

const MB = 1024 * 1024;
const recordPath = (platform, moduleKey, recordId) => `approval-workflow/${platform}/${moduleKey}/${encodeURIComponent(recordId)}`;
const toInput = (field, value) => field.input === 'datetime' ? String(value || '').replace(' ', 'T').slice(0, 16) : value;
const fromInput = (field, value) => field.input === 'datetime' && value ? `${value.replace('T', ' ')}:00`.slice(0, 19) : value;
const optionValue = (option) => (typeof option === 'string' ? option : option.value);
const optionLabel = (option) => (typeof option === 'string' ? option : option.label);
const sameValue = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
const isBlank = (value) => (Array.isArray(value) ? value.length === 0 : String(value ?? '').trim() === '');
// AppSheet's Show_If on another field of the record (e.g. Payment Date only when the lot is Paid).
export const fieldShown = (field, values) => !field.showIf || String(values[field.showIf.field] ?? '').trim() === field.showIf.equals;
const fileName = (path) => String(path || '').split('/').pop();

// Loads a stored AppSheet file through the API (the request carries the user's session).
// Also used by the Approvals review panel to show a record's photos and documents.
export function useStoredFile(platform, moduleKey, recordId, field, enabled) {
  const [state, setState] = useState({ url: null, error: null, loading: false });
  useEffect(() => {
    if (!enabled) return undefined;
    let url = null;
    let cancelled = false;
    setState({ url: null, error: null, loading: true });
    api.get(`${recordPath(platform, moduleKey, recordId)}/files/${encodeURIComponent(field)}`, { responseType: 'blob' })
      .then(async ({ data }) => {
        if (data?.type === 'application/json') {
          // Older files live in Google Drive; the API answers with the Drive file to show instead.
          const { driveFileId } = JSON.parse(await data.text());
          if (!cancelled) setState({ url: null, driveUrl: `https://drive.google.com/file/d/${driveFileId}/preview`, error: null, loading: false });
          return;
        }
        url = URL.createObjectURL(data);
        if (!cancelled) setState({ url, error: null, loading: false });
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error.response?.status === 404 ? 'File not found in storage' : 'Could not load the file';
        setState({ url: null, error: message, loading: false });
      });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [platform, moduleKey, recordId, field, enabled]);
  return state;
}

function FileField({ platform, moduleKey, recordId, file, chosen, onChoose, disabled }) {
  const current = useStoredFile(platform, moduleKey, recordId, file.name, file.stored);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!chosen || !chosen.type.startsWith('image/')) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(chosen);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chosen]);

  function choose(event) {
    const selected = event.target.files?.[0] || null;
    event.target.value = '';
    if (!selected) return;
    if (selected.size > file.maxBytes) { toast.error(`${selected.name} is larger than ${file.maxBytes / MB} MB.`); return; }
    if (file.kind === 'image' && !selected.type.startsWith('image/')) { toast.error(`${file.name} needs an image (JPG, PNG, GIF or WEBP).`); return; }
    onChoose(selected);
  }

  return <div className="border rounded p-2 mb-2">
    <div className="d-flex justify-content-between align-items-center mb-2">
      <strong>{file.name}</strong>
      <span className="badge bg-light text-dark">{file.kind === 'image' ? 'Image' : 'Document'}</span>
    </div>
    <div className="d-flex gap-3 align-items-start flex-wrap">
      <div style={{ minWidth: 140 }}>
        <div className="small text-muted mb-1">Current</div>
        {!file.value && <div className="small text-muted">No file</div>}
        {file.value && !file.stored && <div className="small text-muted" title={file.value}>Stored outside AppSheet storage: {fileName(file.value)}</div>}
        {file.stored && current.loading && <Spinner size="sm" animation="border" />}
        {file.stored && current.error && <div className="small text-danger">{current.error}</div>}
        {current.url && file.kind === 'image' && <a href={current.url} target="_blank" rel="noreferrer"><img src={current.url} alt={file.name} style={{ maxWidth: 140, maxHeight: 110, objectFit: 'cover' }} className="rounded border" /></a>}
        {current.url && file.kind !== 'image' && <a href={current.url} target="_blank" rel="noreferrer" className="small">Open {fileName(file.value)}</a>}
        {current.driveUrl && <a href={current.driveUrl} target="_blank" rel="noreferrer" className="small">Open {fileName(file.value)} (Google Drive)</a>}
      </div>
      {chosen && <div style={{ minWidth: 140 }}>
        <div className="small text-muted mb-1">Replacement</div>
        {preview ? <img src={preview} alt="Replacement" style={{ maxWidth: 140, maxHeight: 110, objectFit: 'cover' }} className="rounded border" />
          : <div className="small">{chosen.name}</div>}
        <div className="small text-muted">{(chosen.size / MB).toFixed(2)} MB</div>
      </div>}
    </div>
    <div className="d-flex gap-2 mt-2 align-items-center">
      <Form.Control type="file" size="sm" accept={file.accept} onChange={choose} disabled={disabled} aria-label={`Replace ${file.name}`} />
      {chosen && <Button size="sm" variant="outline-secondary" disabled={disabled} onClick={() => onChoose(null)}>Keep current</Button>}
    </div>
    <div className="small text-muted mt-1">{file.kind === 'image' ? 'JPG, PNG, GIF or WEBP' : 'PDF, Word, Excel or an image'}, up to {file.maxBytes / MB} MB. The current file is kept until the new one is uploaded.</div>
  </div>;
}

// An AppSheet EnumList: the chosen values as removable chips, plus a box to add one (typed values only where
// AppSheet allows other values).
function ListInput({ id, field, value, onChange, disabled }) {
  const [draft, setDraft] = useState('');
  const chosen = Array.isArray(value) ? value : [];
  const options = field.options || [];
  const known = new Set(options.map(optionValue));
  const add = (raw) => {
    const item = String(raw || '').trim();
    if (!item || chosen.includes(item)) { setDraft(''); return; }
    if (!field.allowOther && !known.has(item)) { toast.error(`${item} is not one of the choices for ${field.name}.`); return; }
    onChange([...chosen, item]);
    setDraft('');
  };
  return <div>
    <div className="d-flex flex-wrap gap-1 mb-1">
      {chosen.map((item) => <span key={item} className="badge bg-light text-dark border">
        {item}{!disabled && <button type="button" className="btn btn-link btn-sm p-0 ms-1" aria-label={`Remove ${item}`} onClick={() => onChange(chosen.filter((entry) => entry !== item))}>×</button>}
      </span>)}
      {!chosen.length && <span className="small text-muted">None</span>}
    </div>
    <div className="d-flex gap-1">
      <Form.Control id={id} size="sm" list={`${id}-options`} value={draft} disabled={disabled} placeholder={field.allowOther ? 'Choose or type a value' : 'Choose a value'}
        onChange={(event) => { const next = event.target.value; if (!field.allowOther && known.has(next)) add(next); else setDraft(next); }}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(draft); } }} />
      <Button size="sm" variant="outline-secondary" disabled={disabled || !draft.trim()} onClick={() => add(draft)}>Add</Button>
    </div>
    <datalist id={`${id}-options`}>{options.filter((option) => !chosen.includes(optionValue(option))).map((option) =>
      <option key={optionValue(option)} value={optionValue(option)}>{optionLabel(option)}</option>)}</datalist>
  </div>;
}

function FieldInput({ field, value, onChange, disabled }) {
  const id = `edit-${field.name}`;
  const common = { id, value: toInput(field, value) ?? '', disabled, onChange: (event) => onChange(fromInput(field, event.target.value)) };
  let control;
  if (field.input === 'multiselect') {
    control = <ListInput id={id} field={field} value={value} onChange={onChange} disabled={disabled} />;
  } else if (field.input === 'select' && field.allowOther) {
    // AppSheet lets users type a value that is not in the list.
    control = <><Form.Control list={`${id}-options`} maxLength={field.maxLength || undefined} {...common} placeholder="Choose or type a value" />
      <datalist id={`${id}-options`}>{field.options.map((option) => <option key={optionValue(option)} value={optionValue(option)}>{optionLabel(option)}</option>)}</datalist></>;
  } else if (field.input === 'select') {
    control = <Form.Select {...common}><option value="">—</option>{field.options.map((option) =>
      <option key={optionValue(option)} value={optionValue(option)}>{optionLabel(option)}</option>)}</Form.Select>;
  } else if (field.input === 'yesno') {
    control = <Form.Select {...common}><option value="">—</option><option value="TRUE">Yes</option><option value="FALSE">No</option></Form.Select>;
  } else if (field.input === 'textarea') {
    control = <Form.Control as="textarea" rows={3} maxLength={field.maxLength || undefined} {...common} />;
  } else {
    const type = { number: 'number', date: 'date', datetime: 'datetime-local', time: 'time', email: 'email', tel: 'tel', url: 'url' }[field.input] || 'text';
    control = <Form.Control type={type} step={field.input === 'time' ? 1 : field.step} maxLength={field.maxLength || undefined} {...common} />;
  }
  return <Form.Group className="mb-2 col-md-6"><Form.Label htmlFor={id} className="small mb-1">{field.name}{field.required && ' *'}</Form.Label>{control}
    {field.hint && <div className="small text-muted mt-1">{field.hint}</div>}</Form.Group>;
}

/** Dialog that lets a supervisor correct a record's data, images and documents. */
export function SupervisorEditModal({ show, onHide, platform = '3ts', moduleKey, recordId, onSaved }) {
  const [form, setForm] = useState(null);
  const [values, setValues] = useState({});
  const [files, setFiles] = useState({});
  const [note, setNote] = useState('');
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!show) return;
    setForm(null); setFiles({}); setNote(''); setLoadError(null);
    api.get(`${recordPath(platform, moduleKey, recordId)}/edit-form`)
      .then(({ data }) => { setForm(data.form); setValues(Object.fromEntries(data.form.fields.map((field) => [field.name, field.value]))); })
      .catch((error) => setLoadError(error.response?.data?.message || 'Unable to open this record for editing.'));
  }, [show, platform, moduleKey, recordId]);

  // Fields AppSheet hides for the current values are not shown and their edits are not sent.
  const visibleFields = useMemo(() => form ? form.fields.filter((field) => fieldShown(field, values)) : [], [form, values]);
  const changed = useMemo(() => Object.fromEntries(visibleFields
    .filter((field) => !sameValue(values[field.name], field.value))
    .map((field) => [field.name, values[field.name] === '' ? null : values[field.name]])), [visibleFields, values]);
  const chosenFiles = Object.entries(files).filter(([, file]) => file);
  const hasChanges = Object.keys(changed).length > 0 || chosenFiles.length > 0;
  const decided = form && form.status !== 'Pending Approval';

  async function save() {
    const missing = visibleFields.find((field) => field.required && isBlank(values[field.name]));
    if (missing) { toast.error(`${missing.name} is required.`); return; }
    setSaving(true);
    try {
      let data;
      if (chosenFiles.length) {
        const body = new FormData();
        body.append('changes', JSON.stringify(changed));
        body.append('note', note);
        chosenFiles.forEach(([name, file]) => body.append(`file:${name}`, file, file.name));
        ({ data } = await api.post(`${recordPath(platform, moduleKey, recordId)}/supervisor-edit`, body));
      } else {
        ({ data } = await api.post(`${recordPath(platform, moduleKey, recordId)}/supervisor-edit`, { changes: changed, note }));
      }
      toast.success(data.reopened ? 'Changes saved. The record was sent back for approval.' : 'Changes saved.');
      if (data.reopened && data.notification && !data.notification.sent) toast.warn('The supervisor email was not confirmed. Check the company email configuration.');
      if (data.exportReview?.error) toast.warn(`Export review was not refreshed: ${data.exportReview.error}`);
      onSaved?.(data);
      onHide();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to save these changes. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  }

  return <Modal show={show} onHide={saving ? undefined : onHide} size="lg" backdrop={saving ? 'static' : true} keyboard={!saving}>
    <Modal.Header closeButton={!saving}><Modal.Title>Edit {form?.module || 'record'} · {recordId}</Modal.Title></Modal.Header>
    <Modal.Body>
      {loadError && <Alert variant="danger" className="mb-0">{loadError}</Alert>}
      {!form && !loadError && <div className="text-center py-4"><Spinner animation="border" size="sm" /> <span className="ms-2">Loading record…</span></div>}
      {form && <>
        <div className="mb-3 small">
          {form.companyName && <span className="me-3">Company: <strong>{form.companyName}</strong></span>}
          <span>Status: <strong>{form.status}</strong></span>
        </div>
        {decided && <Alert variant="warning" className="py-2 small">This record is {form.status.toLowerCase()}. Saving a change sends it back for approval and notifies the company supervisor.</Alert>}
        {!!form.files.length && <><h6>Images and documents</h6>
          {form.files.map((file) => <FileField key={file.name} platform={platform} moduleKey={moduleKey} recordId={recordId} file={file}
            chosen={files[file.name] || null} disabled={saving} onChoose={(chosen) => setFiles((prev) => ({ ...prev, [file.name]: chosen }))} />)}
        </>}
        {!!form.fields.length && <><h6 className="mt-3">Data</h6><div className="row">
          {visibleFields.map((field) => <FieldInput key={field.name} field={field} value={values[field.name]} disabled={saving}
            onChange={(value) => setValues((prev) => ({ ...prev, [field.name]: value }))} />)}
        </div></>}
        <Form.Group className="mt-2"><Form.Label className="small mb-1">Reason for the change (kept in the edit history)</Form.Label>
          <Form.Control as="textarea" rows={2} maxLength={1000} value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} /></Form.Group>
        {!!form.edits?.length && <details className="mt-3"><summary className="small">Edit history ({form.edits.length})</summary>
          {form.edits.map((entry, index) => <div key={index} className="border-bottom py-2 small">
            <strong>{entry.actor_name || entry.actor_email}</strong> · {entry.created_at ? new Date(entry.created_at).toLocaleString() : ''}
            <div style={{ whiteSpace: 'pre-wrap' }}>{entry.reason}</div></div>)}
        </details>}
      </>}
    </Modal.Body>
    <Modal.Footer>
      <Button variant="secondary" onClick={onHide} disabled={saving}>Cancel</Button>
      <Button variant="primary" onClick={save} disabled={!form || !hasChanges || saving}>
        <BusyLabel busy={saving} busyText={chosenFiles.length ? 'Uploading and saving…' : 'Saving…'}>Save changes</BusyLabel>
      </Button>
    </Modal.Footer>
  </Modal>;
}

/** Edit button shown to supervisors on records they may correct. */
export default function RecordEditButton({ platform = '3ts', moduleKey, recordId, onSaved, size = 'sm', className = '' }) {
  const [open, setOpen] = useState(false);
  // Rows that open a detail view on click must not react to clicks on the button or inside the dialog.
  return <span onClick={(event) => event.stopPropagation()}>
    <button type="button" className={`btn btn-${size} btn-outline-primary ${className}`} onClick={() => setOpen(true)} title="Edit data, images and documents">
      <i className="fa fa-pencil me-1" aria-hidden="true" />Edit
    </button>
    {open && <SupervisorEditModal show={open} onHide={() => setOpen(false)} platform={platform} moduleKey={moduleKey} recordId={recordId} onSaved={onSaved} />}
  </span>;
}

const FILE_LIMITS = {
  image: { accept: 'image/jpeg,image/png,image/gif,image/webp', maxBytes: 10 * MB, hint: 'JPG, PNG, GIF or WEBP' },
  document: { accept: '.pdf,.doc,.docx,.xls,.xlsx,image/jpeg,image/png,image/gif,image/webp', maxBytes: 20 * MB, hint: 'PDF, Word, Excel or an image' },
};

/** Replaces a single stored file (image or document) of a record. The file is saved the AppSheet way, so the
 *  app and the dashboard both show it, and the record goes back for approval. */
export function ReplaceFileButton({ platform = '3ts', moduleKey, recordId, column, label, kind = 'document', hasFile = true, onSaved, className = '', contentClassName }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const limits = FILE_LIMITS[kind] || FILE_LIMITS.document;

  function close() {
    if (saving) return;
    setOpen(false); setFile(null); setNote('');
  }

  function choose(event) {
    const selected = event.target.files?.[0] || null;
    if (selected && selected.size > limits.maxBytes) {
      toast.error(`${selected.name} is larger than ${limits.maxBytes / MB} MB.`);
      event.target.value = '';
      return;
    }
    setFile(selected);
  }

  async function save() {
    if (!file) return;
    setSaving(true);
    try {
      const body = new FormData();
      body.append('changes', '{}');
      body.append('note', note);
      body.append(`file:${column}`, file, file.name);
      const { data } = await api.post(`${recordPath(platform, moduleKey, recordId)}/supervisor-edit`, body);
      toast.success(data.reopened ? `${label} replaced. It was sent back for approval.` : `${label} replaced.`);
      if (data.exportReview?.error) toast.warn(`Export review was not refreshed: ${data.exportReview.error}`);
      setOpen(false); setFile(null); setNote('');
      onSaved?.(data);
    } catch (error) {
      toast.error(error.response?.data?.message || `Unable to replace ${label}. Nothing was changed.`);
    } finally {
      setSaving(false);
    }
  }

  return <span onClick={(event) => event.stopPropagation()}>
    <button type="button" className={`btn btn-outline-primary ${className}`} onClick={() => setOpen(true)} title={`${hasFile ? 'Replace' : 'Upload'} ${label}`}>
      <i className="fa fa-pencil me-1" aria-hidden="true" />{hasFile ? 'Edit' : 'Upload'}
    </button>
    {open && <Modal show onHide={close} backdrop={saving ? 'static' : true} keyboard={!saving} contentClassName={contentClassName}>
      <Modal.Header closeButton={!saving}><Modal.Title>{hasFile ? 'Replace' : 'Upload'} {label}</Modal.Title></Modal.Header>
      <Modal.Body>
        <Form.Group className="mb-3">
          <Form.Label>New file</Form.Label>
          <Form.Control type="file" accept={limits.accept} onChange={choose} disabled={saving} aria-label={`New file for ${label}`} />
          <div className="small text-muted mt-1">{limits.hint}, up to {limits.maxBytes / MB} MB. {hasFile ? 'The current file stays in place until the new one is uploaded.' : ''}</div>
        </Form.Group>
        <Form.Group>
          <Form.Label>Note (optional)</Form.Label>
          <Form.Control as="textarea" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} disabled={saving} placeholder="What was wrong with the previous file?" />
        </Form.Group>
        <Alert variant="warning" className="mt-3 mb-0 small">The new file is saved where AppSheet keeps its files, so the app and the dashboard both show it. This document goes back for approval.</Alert>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={close} disabled={saving}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={!file || saving}><BusyLabel busy={saving} busyText="Uploading and saving…">Save</BusyLabel></Button>
      </Modal.Footer>
    </Modal>}
  </span>;
}

// Missing KYC document types as the API lists them -> how AppSheet records them (Document, Other Document).
const DOCUMENT_TYPES = { KYC: { document: 'Other', other: 'KYC' }, Other: { document: 'Other', other: null } };

/** Lets a supervisor upload a missing company document. The API creates the row and stores the file the AppSheet
 *  way, so the document shows in the app and on the dashboard, and it goes for approval. */
export function AddDocumentButton({ platform = '3ts', companyId, missingType, onSaved, className = '' }) {
  const mapped = DOCUMENT_TYPES[missingType] || { document: missingType, other: '' };
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [otherName, setOtherName] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const limits = FILE_LIMITS.document;
  const needsName = mapped.other === null;

  function close() {
    if (saving) return;
    setOpen(false); setFile(null); setOtherName(''); setNote('');
  }

  function choose(event) {
    const selected = event.target.files?.[0] || null;
    if (selected && selected.size > (selected.type.startsWith('image/') ? FILE_LIMITS.image.maxBytes : limits.maxBytes)) {
      toast.error(`${selected.name} is too large.`);
      event.target.value = '';
      return;
    }
    setFile(selected);
  }

  async function save() {
    if (!file || (needsName && !otherName.trim())) return;
    setSaving(true);
    try {
      const body = new FormData();
      body.append('document', mapped.document);
      body.append('otherDocument', needsName ? otherName.trim() : mapped.other);
      body.append('note', note);
      body.append('file:File', file, file.name);
      const { data } = await api.post(`approval-workflow/${platform}/companies/${encodeURIComponent(companyId)}/documents`, body);
      toast.success(`${missingType} uploaded. It was sent for approval.`);
      if (data.notification && data.notification.sent === false) toast.warn('The supervisor email was not confirmed. Check the company email configuration.');
      setOpen(false); setFile(null); setOtherName(''); setNote('');
      onSaved?.(data);
    } catch (error) {
      toast.error(error.response?.data?.message || `Unable to upload ${missingType}. Nothing was saved.`);
    } finally {
      setSaving(false);
    }
  }

  return <span onClick={(event) => event.stopPropagation()}>
    <button type="button" className={`btn btn-outline-primary ${className}`} onClick={() => setOpen(true)} title={`Upload ${missingType}`}>
      <i className="fa fa-upload me-1" aria-hidden="true" />Upload
    </button>
    {open && <Modal show onHide={close} backdrop={saving ? 'static' : true} keyboard={!saving}>
      <Modal.Header closeButton={!saving}><Modal.Title>Upload {missingType}</Modal.Title></Modal.Header>
      <Modal.Body>
        {needsName && <Form.Group className="mb-3">
          <Form.Label>Document name</Form.Label>
          <Form.Control value={otherName} maxLength={200} onChange={(event) => setOtherName(event.target.value)} disabled={saving} aria-label="Document name" placeholder="e.g. Trading License" />
        </Form.Group>}
        <Form.Group className="mb-3">
          <Form.Label>File</Form.Label>
          <Form.Control type="file" accept={limits.accept} onChange={choose} disabled={saving} aria-label={`File for ${missingType}`} />
          <div className="small text-muted mt-1">PDF, Word or Excel up to 20 MB, or an image up to 10 MB.</div>
        </Form.Group>
        <Form.Group>
          <Form.Label>Note (optional)</Form.Label>
          <Form.Control as="textarea" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} disabled={saving} />
        </Form.Group>
        <Alert variant="info" className="mt-3 mb-0 small">The document is saved where AppSheet keeps its files, so the app and the dashboard both show it. It is sent for approval.</Alert>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={close} disabled={saving}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={!file || (needsName && !otherName.trim()) || saving}><BusyLabel busy={saving} busyText="Uploading…">Upload</BusyLabel></Button>
      </Modal.Footer>
    </Modal>}
  </span>;
}
