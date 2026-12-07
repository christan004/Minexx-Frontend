import React, { useContext, useEffect, useRef, useState } from 'react';
import { isSupervisor } from '../../../services/reviewAccess';
import { Link, useParams } from 'react-router-dom';
import { Button, Modal } from 'react-bootstrap';
import { toast } from 'react-toastify';
import { Document, Page, pdfjs } from 'react-pdf';
import { ThemeContext } from '../../../context/ThemeContext';
import axiosInstance from '../../../services/AxiosInstance';
import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
import 'react-pdf/dist/esm/Page/TextLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

const DEFAULT_SIGNATURE = { x: 0.15, y: 0.65, width: 0.25 };
const DEFAULT_STAMP = { x: 0.58, y: 0.65, width: 0.18 };
const MAX_SIGNATURE_SIZE = 2 * 1024 * 1024;
const MAX_STAMP_SIZE = 5 * 1024 * 1024;
const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Could not read the selected image'));
  reader.readAsDataURL(file);
});

const SignaturePad = ({ onSave, onClose }) => {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const point = (event) => {
    const canvas = canvasRef.current; const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  const start = (event) => { drawing.current = true; event.currentTarget.setPointerCapture(event.pointerId); const ctx = canvasRef.current.getContext('2d'); const p = point(event); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const move = (event) => { if (!drawing.current) return; const ctx = canvasRef.current.getContext('2d'); const p = point(event); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#172b4d'; ctx.lineTo(p.x, p.y); ctx.stroke(); };
  const stop = () => { drawing.current = false; };
  const clear = () => canvasRef.current.getContext('2d').clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  return <div><canvas ref={canvasRef} width="700" height="220" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} style={{ width: '100%', height: 180, border: '1px solid #ced4da', borderRadius: 5, touchAction: 'none', background: '#fff' }} /><div className="d-flex justify-content-end gap-2 mt-3"><Button variant="light" onClick={clear}>Clear</Button><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(canvasRef.current.toDataURL('image/png'))}>Use signature</Button></div></div>;
};

const AssessmentDocumentSigning = ({ language }) => {
  const { changeTitle } = useContext(ThemeContext);
  const { assessmentId } = useParams();
  const user = JSON.parse(localStorage.getItem('_authUsr') || '{}');
  const isApprover = isSupervisor(user);
  const endpoint = `assessment-document/${assessmentId}`;
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [documentUrl, setDocumentUrl] = useState('');
  const [pdfWidth, setPdfWidth] = useState(760);
  const [signature, setSignature] = useState(null);
  const [stamp, setStamp] = useState(null);
  const [signaturePosition, setSignaturePosition] = useState(DEFAULT_SIGNATURE);
  const [stampPosition, setStampPosition] = useState(DEFAULT_STAMP);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const viewerRef = useRef(null);
  const urlRef = useRef('');
  const imageUrlsRef = useRef([]);

  useEffect(() => { changeTitle('Official Site Assessment | Minexx'); }, [language, changeTitle]);
  useEffect(() => {
    const resize = () => setPdfWidth(Math.min(900, Math.max(320, (viewerRef.current?.clientWidth || window.innerWidth - 40) - 8)));
    resize(); window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, []);

  const loadDocument = async (completed) => {
    const response = await axiosInstance.get(`${endpoint}/${completed ? 'final.pdf' : 'template.pdf'}`, { responseType: 'blob' });
    const next = URL.createObjectURL(response.data);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = next; setDocumentUrl(next);
  };
  const loadDraftImage = async (kind) => {
    const response = await axiosInstance.get(`${endpoint}/images/${kind}`, { responseType: 'blob' });
    const objectUrl = URL.createObjectURL(response.data); imageUrlsRef.current.push(objectUrl);
    if (kind === 'signature') setSignature(objectUrl); else setStamp(objectUrl);
  };
  const refresh = async () => {
    try {
      const response = await axiosInstance.get(`${endpoint}/signing-state`);
      setWorkflow(response.data.workflow);
      setSignaturePosition(response.data.workflow.signaturePosition || response.data.workflow.defaultSignaturePosition || DEFAULT_SIGNATURE);
      setStampPosition(response.data.workflow.stampPosition || response.data.workflow.defaultStampPosition || DEFAULT_STAMP);
      if (isApprover && !response.data.workflow.canDownload) {
        if (response.data.workflow.hasSignature) await loadDraftImage('signature');
        if (response.data.workflow.hasStamp) await loadDraftImage('stamp');
      }
      await loadDocument(response.data.workflow.canDownload);
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to refresh the signing workflow.'); }
  };
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await axiosInstance.get(`${endpoint}/signing-state`);
        if (!active) return;
        setWorkflow(response.data.workflow);
        setSignaturePosition(response.data.workflow.signaturePosition || response.data.workflow.defaultSignaturePosition || DEFAULT_SIGNATURE);
        setStampPosition(response.data.workflow.stampPosition || response.data.workflow.defaultStampPosition || DEFAULT_STAMP);
        if (isApprover && !response.data.workflow.canDownload) {
          if (response.data.workflow.hasSignature) await loadDraftImage('signature');
          if (response.data.workflow.hasStamp) await loadDraftImage('stamp');
        }
        const pdf = await axiosInstance.get(`${endpoint}/${response.data.workflow.canDownload ? 'final.pdf' : 'template.pdf'}`, { responseType: 'blob' });
        if (!active) return;
        const next = URL.createObjectURL(pdf.data); urlRef.current = next; setDocumentUrl(next);
      } catch (error) { if (active) toast.error(error.response?.data?.message || 'Unable to load this assessment report.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; if (urlRef.current) URL.revokeObjectURL(urlRef.current); imageUrlsRef.current.forEach(URL.revokeObjectURL); };
  }, [endpoint]);

  const saveSignature = async (signatureImage) => {
    setSubmitting(true);
    try {
      const response = await axiosInstance.post(`${endpoint}/signature`, { signatureImage });
      setWorkflow(response.data.workflow); setShowSignaturePad(false); setSignature(signatureImage); toast.success('E-signature added. Drag it to position it on the PDF.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to save the signature.'); }
    finally { setSubmitting(false); }
  };
  const chooseStamp = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_STAMP_SIZE) { toast.error('Choose a PNG or JPG stamp image smaller than 5 MB.'); event.target.value = ''; return; }
    setSubmitting(true);
    try {
      const stampImage = await readAsDataUrl(file);
      const response = await axiosInstance.post(`${endpoint}/stamp`, { stampImage });
      setWorkflow(response.data.workflow); setStamp(stampImage); toast.success('Stamp added. Drag and resize it on the PDF.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to upload the stamp.'); }
    finally { setSubmitting(false); event.target.value = ''; }
  };
  const chooseSignature = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_SIGNATURE_SIZE) { toast.error('Choose a PNG or JPG signature image smaller than 2 MB.'); event.target.value = ''; return; }
    setSubmitting(true);
    try {
      const signatureImage = await readAsDataUrl(file);
      const response = await axiosInstance.post(`${endpoint}/signature`, { signatureImage });
      setWorkflow(response.data.workflow); setSignature(signatureImage); toast.success('Signature uploaded. Drag it to position it on the PDF.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to upload the signature.'); }
    finally { setSubmitting(false); event.target.value = ''; }
  };
  const positionChanged = async (kind, next) => {
    const signatureNext = kind === 'signature' ? next : signaturePosition;
    const stampNext = kind === 'stamp' ? next : stampPosition;
    if (kind === 'signature') setSignaturePosition(next); else setStampPosition(next);
    try {
      const response = await axiosInstance.patch(`${endpoint}/positions`, { signature: signatureNext, stamp: stampNext });
      setWorkflow(response.data.workflow);
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to save image position.'); }
  };
  const onPointerDown = (kind, event) => { if (!isApprover || workflow?.canDownload) return; event.preventDefault(); event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setDragging({ kind, startX: event.clientX, startY: event.clientY, initial: kind === 'signature' ? signaturePosition : stampPosition, resize: event.target.dataset.resize === 'true' }); };
  const onPointerMove = (event) => {
    if (!dragging || !viewerRef.current) return;
    const bounds = viewerRef.current.querySelector('[data-signing-page]')?.getBoundingClientRect(); if (!bounds) return;
    const dx = (event.clientX - dragging.startX) / bounds.width; const dy = (event.clientY - dragging.startY) / bounds.height;
    const image = viewerRef.current.querySelector(`[data-overlay="${dragging.kind}"] img`);
    const maxWidthByHeight = image?.naturalWidth && image?.naturalHeight
      ? bounds.height * image.naturalWidth / (bounds.width * image.naturalHeight) : 0.48;
    const nextWidth = dragging.resize ? Math.min(0.48, maxWidthByHeight, Math.max(0.06, dragging.initial.width + dx)) : dragging.initial.width;
    const imageHeight = image?.naturalWidth && image?.naturalHeight
      ? nextWidth * bounds.width * image.naturalHeight / (bounds.height * image.naturalWidth) : nextWidth * 0.4;
    const next = dragging.resize
      ? { ...dragging.initial, width: nextWidth }
      : { ...dragging.initial, x: Math.max(0, Math.min(1 - nextWidth, dragging.initial.x + dx)), y: Math.max(0, Math.min(1 - imageHeight, dragging.initial.y + dy)) };
    if (dragging.kind === 'signature') setSignaturePosition(next); else setStampPosition(next);
  };
  const onPointerUp = () => { if (!dragging) return; const kind = dragging.kind; const next = kind === 'signature' ? signaturePosition : stampPosition; setDragging(null); positionChanged(kind, next); };
  const confirm = async () => {
    setConfirming(false); setSubmitting(true);
    try {
      const response = await axiosInstance.post(`${endpoint}/confirm`, { signature: signaturePosition, stamp: stampPosition });
      setWorkflow(response.data.workflow); await loadDocument(true); toast.success('Assessment PDF finalized and locked.');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to finalize the document.'); }
    finally { setSubmitting(false); }
  };
  const downloadFinal = async () => {
    try {
      const response = await axiosInstance.get(`${endpoint}/final.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data); const link = document.createElement('a'); link.href = url; link.download = `assessment-${assessmentId}-signed.pdf`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to download the finalized PDF.'); }
  };
  // The approval box is on the report's last page; the server says which one.
  const signingPage = workflow?.signaturePage || numPages;
  const renderImage = (kind, src, hasStored, position) => {
    if (!src || !isApprover || workflow?.canDownload) return null;
    return <div data-overlay={kind} onPointerDown={(event) => onPointerDown(kind, event)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      style={{ position: 'absolute', left: `${position.x * 100}%`, top: `${position.y * 100}%`, width: `${position.width * 100}%`, zIndex: 5, cursor: dragging?.kind === kind ? 'grabbing' : 'grab', touchAction: 'none', border: '1px dashed #0877b9', background: 'rgba(255,255,255,.18)' }}>
      <img src={src} alt={kind === 'signature' ? 'Signature placement' : 'Stamp placement'} draggable="false" style={{ width: '100%', height: 'auto', display: 'block', pointerEvents: 'none' }} />
      <span data-resize="true" onPointerDown={(event) => onPointerDown(kind, event)} style={{ position: 'absolute', right: -7, bottom: -7, width: 16, height: 16, borderRadius: '50%', background: '#0877b9', border: '2px solid white', cursor: 'nwse-resize' }} />
    </div>;
  };

  return <div>
    <div className="row page-titles"><ol className="breadcrumb"><li className="breadcrumb-item"><Link to="/overview">Dashboard</Link></li><li className="breadcrumb-item"><Link to="/assessments">Assessments</Link></li><li className="breadcrumb-item active">Assessment Report</li></ol></div>
    <div className="card mb-3"><div className="card-header"><h3 className="card-title">Assessment {workflow?.siteName || assessmentId} — PDF</h3></div><div className="card-body">
      {loading ? <div className="text-muted">Loading report…</div> : !workflow ? <div className="alert alert-danger">This assessment report is unavailable.</div> : String(workflow.assessmentStatus || '').toLowerCase() !== 'approved' ? <div className="alert alert-warning">This assessment is pending approval and is only visible to the approver.</div> : <>
        {isApprover && !workflow.canDownload && <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <Button onClick={() => setShowSignaturePad(true)} disabled={submitting}>{workflow.hasSignature ? 'Redraw Signature' : 'Draw Signature'}</Button>
          <label className={`btn btn-outline-primary mb-0 ${submitting ? 'disabled' : ''}`}>{workflow.hasSignature ? 'Replace Signature from File' : 'Upload Signature'}<input type="file" accept="image/png,image/jpeg" className="d-none" disabled={submitting} onChange={chooseSignature} /></label>
          <label className={`btn btn-outline-primary mb-0 ${submitting ? 'disabled' : ''}`}>Attach Stamp<input type="file" accept="image/png,image/jpeg" className="d-none" disabled={submitting} onChange={chooseStamp} /></label>
          <Button variant="success" onClick={() => setConfirming(true)} disabled={submitting || !workflow.hasSignature || !workflow.hasStamp}>{submitting ? 'Finalizing…' : 'Confirm E-Signature & Stamp'}</Button>
          <Button variant="light" onClick={refresh} disabled={submitting}>Refresh</Button>
        </div>}
        {workflow.canDownload && <div className="alert alert-success d-flex justify-content-between align-items-center flex-wrap gap-2"><span>Final PDF is locked and ready.</span><Button onClick={downloadFinal}>Download finalized PDF</Button></div>}
        {!isApprover && <div className="alert alert-info">Approved report · Read-only</div>}
        <div ref={viewerRef} className="d-flex justify-content-center overflow-auto" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {documentUrl && <Document file={documentUrl} onLoadSuccess={({ numPages: pages }) => setNumPages(pages)} loading={<div className="p-5">Loading PDF preview…</div>} error={<div className="alert alert-danger">Unable to render PDF preview.</div>}>
            {Array.from({ length: numPages }, (_, index) => index + 1).map((pageNumber) => <div key={pageNumber} data-signing-page={pageNumber === signingPage ? 'true' : undefined} className="pdf-page-wrap mb-3" style={{ position: 'relative', width: pdfWidth, maxWidth: '100%', boxShadow: '0 2px 12px rgba(0,0,0,.18)' }}>
              <Page pageNumber={pageNumber} width={pdfWidth} renderAnnotationLayer={false} renderTextLayer={false} />
              {pageNumber === signingPage && renderImage('signature', signature, workflow.hasSignature, signaturePosition)}
              {pageNumber === signingPage && renderImage('stamp', stamp, workflow.hasStamp, stampPosition)}
            </div>)}
          </Document>}
        </div>
        {isApprover && !workflow.canDownload && <small className="d-block text-muted mt-2">Drag signature and stamp to position them. Use the blue corner handle to resize; proportions are preserved.</small>}
      </>}
    </div></div>
    <Modal show={showSignaturePad} onHide={() => setShowSignaturePad(false)} centered><Modal.Header closeButton><Modal.Title>Draw E-Signature</Modal.Title></Modal.Header><Modal.Body><p>Draw your signature below using a mouse, stylus, or finger.</p><SignaturePad onClose={() => setShowSignaturePad(false)} onSave={saveSignature} /></Modal.Body></Modal>
    <Modal show={confirming} onHide={() => setConfirming(false)} centered><Modal.Header closeButton><Modal.Title>Finalize assessment PDF?</Modal.Title></Modal.Header><Modal.Body>This will embed the signature and stamp at their shown positions and lock the finalized PDF. It cannot be changed after confirmation.</Modal.Body><Modal.Footer><Button variant="secondary" onClick={() => setConfirming(false)}>Review document</Button><Button variant="success" onClick={confirm} disabled={submitting}>{submitting ? 'Finalizing…' : 'Confirm and finalize'}</Button></Modal.Footer></Modal>
  </div>;
};

export default AssessmentDocumentSigning;
