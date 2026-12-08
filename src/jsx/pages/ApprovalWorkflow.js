import {mayReviewModule} from '../../services/reviewAccess';
import React, { useCallback, useEffect, useState } from 'react';
import { Button, Form, Spinner, Table } from 'react-bootstrap';
import { toast } from 'react-toastify';
import axiosInstance from '../../services/ApprovalApi';

import { showDecisionResult } from './SubmissionDecision';
import BusyLabel from '../components/BusyLabel';
import { SupervisorEditModal } from '../components/SupervisorEdit';

const HISTORY_LABELS = { submitted: 'Submitted', resubmitted: 'Resubmitted', approve: 'Approved', reject: 'Disapproved', edited: 'Edited', supervisor_edited: 'Edited by supervisor', edited_after_approval: 'Changed after approval' };

const PLATFORMS = ['3ts', 'gold'];
export default function ApprovalWorkflow() {
  const [platform, setPlatform] = useState('3ts');
  const [pending, setPending] = useState([]);
  const [mine, setMine] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [changes, setChanges] = useState('{}');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deciding, setDeciding] = useState(null); // 'approve' or 'reject' while saving
  const [editing, setEditing] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pendingResponse, mineResponse] = await Promise.all([
        axiosInstance.get(`approval-workflow/${platform}/pending`),
        axiosInstance.get(`approval-workflow/${platform}/mine`),
      ]);
      setPending(pendingResponse.data.approvals || []);
      setMine(mineResponse.data.submissions || []);
      setSelected(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load approval workflow.');
    } finally { setLoading(false); }
  }, [platform]);

  useEffect(() => { load(); }, [load]);

  const openRecord = async (item) => {
    if(platform==='3ts' && item.module==='export'){
      window.location.assign('/exports/ref~'+encodeURIComponent(item.record_id));
      return;
    }
    setLoading(true);
    try {
      const response = await axiosInstance.get(`approval-workflow/${platform}/${item.module}/${encodeURIComponent(item.record_id)}`);
      setSelected(response.data.approval);
      const editable = response.data.approval.permissions?.editableFields || [];
      setChanges(JSON.stringify(Object.fromEntries(editable.map((field) => [field, response.data.approval.record?.[field] ?? null])), null, 2));
      setReason('');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to open this record.'); }
    finally { setLoading(false); }
  };

  const decide = async (decision) => {
    if (decision === 'reject' && !reason.trim()) { toast.error('Enter a rejection reason.'); return; }
    if (!selected) return;
    setSaving(true);
    setDeciding(decision);
    try {
      const { data } = await axiosInstance.patch(`approval-workflow/${platform}/${selected.moduleKey}/${encodeURIComponent(selected.workflow.record_id)}/decision`, { decision, reason });
      showDecisionResult(data.workflow.status, data.notification);
      await load();
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to save the decision.'); }
    finally { setSaving(false); setDeciding(null); }
  };

  const resubmit = async () => {
    let parsed;
    try { parsed = JSON.parse(changes); } catch (_) { toast.error('Corrected record must be valid JSON.'); return; }
    setSaving(true);
    try {
      await axiosInstance.patch(`approval-workflow/${platform}/${selected.moduleKey}/${encodeURIComponent(selected.workflow.record_id)}/resubmit`, { changes: parsed });
      toast.success('Corrections resubmitted for approval.');
      await load();
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to resubmit this record.'); }
    finally { setSaving(false); }
  };

  const afterEdit = async () => {
    const item = { module: selected.moduleKey, record_id: selected.workflow.record_id };
    await load();
    await openRecord(item);
  };

  return <div className="container-fluid">
    <div className="row page-titles"><ol className="breadcrumb"><li className="breadcrumb-item active">Approval Workflow</li></ol></div>
    <div className="card"><div className="card-body d-flex align-items-center justify-content-between">
      <h3 className="mb-0">Approval Workflow</h3>
      <Form.Select aria-label="Platform" value={platform} onChange={(event) => setPlatform(event.target.value)} style={{ maxWidth: 180 }}>
        {PLATFORMS.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
      </Form.Select>
    </div></div>
    <div className="row">
      <div className="col-xl-7">
        <div className="card"><div className="card-header"><h4 className="card-title">Pending approvals</h4><Button size="sm" variant="outline-primary" onClick={load}>Refresh</Button></div>
          <div className="card-body table-responsive">{loading && <Spinner size="sm" animation="border" />}
            {!loading && <Table hover responsive><thead><tr><th>Module</th><th>Reference</th><th>Company</th><th>Submitted</th><th /></tr></thead><tbody>
              {pending.map((item) => <tr key={`${item.module}-${item.record_id}`}><td>{item.moduleLabel || item.module}</td><td>{item.record_id}</td><td>{item.company_name || item.company_id || '—'}</td><td>{item.submitted_at ? new Date(item.submitted_at).toLocaleString() : '—'}</td><td><Button size="sm" onClick={() => openRecord(item)}>Review</Button></td></tr>)}
              {!pending.length && <tr><td colSpan="5" className="text-center">No pending approvals.</td></tr>}
            </tbody></Table>}
          </div>
        </div>
        <div className="card"><div className="card-header"><h4 className="card-title">My submissions</h4></div><div className="card-body table-responsive">
          <Table hover responsive><thead><tr><th>Module</th><th>Reference</th><th>Status</th><th>Submitted</th><th /></tr></thead><tbody>
            {mine.map((item) => <tr key={`${item.module}-${item.record_id}`}><td>{item.moduleLabel || item.module}</td><td>{item.record_id}</td><td>{item.status}</td><td>{item.submitted_at ? new Date(item.submitted_at).toLocaleString() : '—'}</td><td><Button size="sm" variant="outline-primary" onClick={() => openRecord(item)}>Open</Button></td></tr>)}
            {!mine.length && <tr><td colSpan="5" className="text-center">No submissions found.</td></tr>}
          </tbody></Table>
        </div></div>
      </div>
      <div className="col-xl-5">
        <div className="card"><div className="card-header"><h4 className="card-title">Record review</h4></div><div className="card-body">
          {!selected && <p className="text-muted mb-0">Choose a pending approval or one of your submissions.</p>}
          {selected && <>
            <div className="d-flex justify-content-between align-items-start"><p><strong>{selected.module}</strong> · {selected.workflow.record_id}</p>
              {selected.permissions.canSupervisorEdit && <Button size="sm" variant="outline-primary" disabled={saving} onClick={() => setEditing(true)}><i className="fa fa-pencil me-1" aria-hidden="true" />Edit record</Button>}</div>
            {editing && <SupervisorEditModal show={editing} onHide={() => setEditing(false)} platform={platform} moduleKey={selected.moduleKey} recordId={selected.workflow.record_id} onSaved={afterEdit} />}
            <p>Status: <strong>{selected.workflow.status}</strong></p>
            {selected.workflow.rejection_reason && <div className="alert alert-warning">{selected.workflow.rejection_reason}</div>}
            <details className="mb-3"><summary>Record details</summary><pre className="mt-2" style={{ whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto' }}>{JSON.stringify(selected.displayRecord || selected.record, null, 2)}</pre></details>
            {mayReviewModule(selected.moduleKey) && selected.permissions.canReview && <>
              <Form.Group className="mb-3"><Form.Label>Rejection reason (required to reject)</Form.Label><Form.Control as="textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} /></Form.Group>
              <div className="d-flex gap-2"><Button disabled={saving} onClick={() => decide('approve')}><BusyLabel busy={deciding === 'approve'} busyText="Approving…">Approve</BusyLabel></Button><Button variant="danger" disabled={saving} onClick={() => decide('reject')}><BusyLabel busy={deciding === 'reject'} busyText="Disapproving…">Disapprove</BusyLabel></Button></div>
            </>}
            {selected.permissions.canResubmit && <div className="mt-3">
              <Form.Group className="mb-3"><Form.Label>Corrected record fields (JSON)</Form.Label><Form.Control as="textarea" rows={10} value={changes} onChange={(event) => setChanges(event.target.value)} /></Form.Group>
              <Button disabled={saving} onClick={resubmit}><BusyLabel busy={saving} busyText="Submitting…">Resubmit for approval</BusyLabel></Button>
            </div>}
            {!!selected.history?.length && <div className="mt-4"><h5>Approval history</h5>{selected.history.map((entry) => <div key={entry.id} className="border-bottom py-2"><strong>{HISTORY_LABELS[entry.action] || entry.action}</strong> · {entry.actor_name || entry.actor_email || 'System'} · {entry.created_at ? new Date(entry.created_at).toLocaleString() : ''}{entry.reason && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{entry.reason}</div>}</div>)}</div>}
          </>}
        </div></div>
      </div>
    </div>
  </div>;
}
