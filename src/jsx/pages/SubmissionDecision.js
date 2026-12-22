import {isReviewOwner} from '../../services/reviewAccess';
import React, { useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/ApprovalApi';
import BusyLabel from '../components/BusyLabel';
import RecordEditButton from '../components/SupervisorEdit';

export function showDecisionResult(status, notification) {
    if (notification?.sent) {
        toast.success(`Decision saved: ${status}. Notification sent.`);
    } else if (notification?.queued) {
        toast.success(`Decision saved: ${status}. The notification email is being sent.`);
    } else {
        const detail = notification?.reason === 'missing_configuration'
            ? 'Check the company’s Trace Agent email configuration.'
            : notification?.reason || 'Check Email Delivery Monitoring.';
        toast.warn(`Decision saved: ${status}. Email delivery was not confirmed. ${detail}`);
    }
}

export default function SubmissionDecision({ moduleKey, row, onDecision, onEdited, recordId = row.ID, platform = '3ts' }) {
    const [saving, setSaving] = useState(null); // the decision being saved
    const status = row.approvalStatus;
    const color = { Approved: 'success', 'Not Approved': 'danger', 'Pending Approval': 'warning text-dark' }[status] || 'secondary';

    async function decide(decision) {
        let reason = '';
        if (decision === 'reject') {
            const input = window.prompt('Enter the rejection reason for the Trace Agent.');
            if (input === null) return;
            reason = input.trim();
            if (!reason || reason.length > 4000) {
                toast.error('Enter a rejection reason of 1 to 4,000 characters.');
                return;
            }
        }
        setSaving(decision);
        try {
            const { data } = await api.patch(`approval-workflow/${platform}/${moduleKey}/${encodeURIComponent(recordId)}/decision`, { decision, reason });
            onDecision(recordId, data.workflow.status);
            showDecisionResult(data.workflow.status, data.notification);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Unable to save the decision.');
        } finally {
            setSaving(null);
        }
    }

    if (!isReviewOwner() && !row.canEditRecord) return null;
    return <div className="d-flex align-items-center gap-1 flex-wrap">
        <span className={`badge bg-${color}`}>{status || '—'}</span>
        {row.canReviewApproval && status === 'Pending Approval' && <>
            <button type="button" className="btn btn-sm btn-success" disabled={Boolean(saving)} onClick={() => decide('approve')}><BusyLabel busy={saving === 'approve'} busyText="Approving…">Approve</BusyLabel></button>
            <button type="button" className="btn btn-sm btn-danger" disabled={Boolean(saving)} onClick={() => decide('reject')}><BusyLabel busy={saving === 'reject'} busyText="Disapproving…">Disapprove</BusyLabel></button>
        </>}
        {row.canEditRecord && <RecordEditButton platform={platform} moduleKey={moduleKey} recordId={recordId} onSaved={(result) => {
            if (result.status && result.status !== status) onDecision(recordId, result.status);
            onEdited?.(recordId, result);
        }} />}
    </div>;
}
