import {isReviewOwner} from '../../services/reviewAccess';
import React, {useEffect,useState} from 'react';
import {Modal} from 'react-bootstrap';
import api from '../../services/ApprovalApi';
import {toast} from 'react-toastify';

export function useExportReview(reference) {
  const [review,setReview]=useState(null);
  const [busy,setBusy]=useState(false);
  const path='export-review/3ts/'+encodeURIComponent(reference);
  useEffect(()=>{
    let active=true;
    setReview(null);
    if(reference)api.get(path).then(r=>{if(active)setReview(r.data);}).catch(e=>{
      if(active && e.response?.status!==403)toast.error('Unable to load export review.');
    });
    return ()=>{active=false;};
  },[reference,path]);
  async function decide(item,decision,reason=''){
    if(decision==='reject'&&!reason.trim()){toast.error('A rejection reason is required.');return;}
    setBusy({key:item.key, decision});
    try {
      const {data}=await api.patch(path,{item:item.key,version:item.version,decision,reason});
      setReview(data);
      toast.success('Decision saved.');
      if(data.notification && !data.notification.sent && !data.notification.queued)toast.warn('Check Email Delivery Monitoring for the notification result.');
      return true;
    }catch(e){
      toast.error(e.response?.data?.message||'Unable to save decision.');
      if(e.response?.status===409){
        try { setReview((await api.get(path)).data); } catch { toast.error('Unable to refresh export review.'); }
      }
      return false;
    }
    finally{setBusy(false);}
  }
  return {review, busy, decide};
}

export function ReviewStatus({status, t = value => value}) {
  const rejected = status === 'Disapproved';
  if (!rejected && status !== 'Approved') return <small>{t(status)}</small>;
  return (
    <span className={`btn btn-${rejected ? 'danger' : 'success'} light btn-sm px-4 d-inline-flex flex-column align-items-center`}>
      <i className={`fa fa-thumbs-${rejected ? 'down' : 'up'}`} aria-hidden="true" />
      {t(status)}
    </span>
  );
}

export function ReviewActions({item, review, busy, decide, t = value => value}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const saving = busy?.key === item?.key;
  function close() {
    setEditing(false);
    setReason('');
  }
  if (!item || item.status === 'Not Uploaded' || !isReviewOwner()) return null;
  const pending = ['Pending Approval', 'Pending Reapproval'].includes(item.status);
  if (!pending || !review.canReview) return <ReviewStatus status={item.status} t={t} />;

  return (
    <div className="d-inline-flex flex-wrap align-items-center gap-2" role="group" aria-label={item.label}>
      <button type="button" className="btn btn-sm btn-success rounded-pill text-nowrap"
        disabled={Boolean(busy)} onClick={() => decide(item, 'approve')}>
        <i aria-hidden="true" className={saving && busy.decision === 'approve' ? 'spinner-border spinner-border-sm me-1' : 'fa fa-check me-1'} />{saving && busy.decision === 'approve' ? t('Approving…') : t('Approve')}
      </button>
      <button type="button" className="btn btn-sm btn-outline-danger rounded-pill text-nowrap"
        disabled={Boolean(busy)} onClick={() => setEditing(true)}>
        <i aria-hidden="true" className="fa fa-times me-1" />{t('Disapprove')}
      </button>
      <Modal show={editing} onHide={() => !busy && close()} centered aria-label={t('Disapprove')}>
        <Modal.Header closeButton={!busy}><Modal.Title>{t('Disapprove')} · {item.label}</Modal.Title></Modal.Header>
        <form onSubmit={async event => {
          event.preventDefault();
          if (!busy && reason.trim() && await decide(item, 'reject', reason.trim())) close();
        }}>
          <Modal.Body>
            <label className="d-block">{t('Reason for disapproval')}
              <textarea autoFocus required rows={4} maxLength={4000} className="form-control mt-2"
                value={reason} disabled={Boolean(busy)} onChange={event => setReason(event.target.value)} />
            </label>
          </Modal.Body>
          <Modal.Footer>
            <button type="button" className="btn btn-light" disabled={Boolean(busy)} onClick={close}>{t('Cancel')}</button>
            <button type="submit" className="btn btn-danger" disabled={Boolean(busy) || !reason.trim()}>
              {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
              {t(saving ? 'Disapproving…' : 'Confirm disapproval')}
            </button>
          </Modal.Footer>
        </form>
      </Modal>
    </div>
  );
}

export default function ExportReview({reference, t = value => value}) {
  const controls = useExportReview(reference);
  if (!controls.review) return null;
  const item = controls.review.items.find(entry => entry.key === 'data');
  return <ReviewActions item={item} {...controls} t={t} />;
}
