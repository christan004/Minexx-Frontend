import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { isSupervisor } from '../../../services/reviewAccess';
import React, { useEffect, useRef, useState } from "react";
import { icon } from '@fortawesome/fontawesome-svg-core/import.macro'
import { Link, useNavigate } from "react-router-dom";
import { Accordion, Modal } from "react-bootstrap";
import { toast } from 'react-toastify';
import { translations } from '../../pages/Locations/MinesTranslation';
import axiosInstance from "../../../services/AxiosInstance";
import BusyLabel from '../BusyLabel';

const AssessmentsTable = ({ assessments, headers,language,user,id,onRefresh}) => {
  const [data, setData] = useState(
    document.querySelectorAll("#allreview tbody tr")
  );
  const navigate = useNavigate()
  const sort = 6;
  const activePag = useRef(0);
  const midpoint = Math.ceil(headers.length / 2);
  const header1 = headers.slice(0, midpoint);
  const header2 = headers.slice(-midpoint);

  const midpoint1 = Math.ceil(header1.length / 2);
  const firstHalf = header1.slice(0, midpoint1);
  const secondHalf = header1.slice(-midpoint1);

  const midpoint2 = Math.ceil(header2.length / 2);
  const thirdHalf = header2.slice(0, midpoint2);
  const fourthHalf = header2.slice(-midpoint2);

  const [assessment, setassessment] = useState()
  const [test, settest] = useState(0);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState(null);
  const [disapprovalReason, setDisapprovalReason] = useState('');
  const [confirming, setConfirming] = useState(false);

  // Active data
  const chageData = (frist, sec) => {
    for (var i = 0; i < data.length; ++i) {
      if (i >= frist && i < sec) {
        data[i].classList.remove("d-none");
      } else {
        data[i].classList.add("d-none");
      }
    }
  };
  
  const t = (key) => {
    if (!translations[language]) {
      console.warn(`Translation for language "${language}" not found`);
      return key;
    }
    return translations[language][key] || key;
  };

  const openConfirmModal = (action, assessmentId) => {
    setConfirmAction(action);
    setSelectedAssessmentId(assessmentId);
    setDisapprovalReason('');
    setShowConfirmModal(true);
  };

  const handleConfirm = async () => {
    if (confirmAction === 'disapprove' && !disapprovalReason.trim()) {
      toast.error('A rejection reason is required.');
      return;
    }
    setConfirming(true);
    try {
      if (confirmAction === 'approve') {
        await handleApprove(selectedAssessmentId);
      } else if (confirmAction === 'disapprove') {
        await handledisapprove(selectedAssessmentId, disapprovalReason);
      }
    } finally {
      setConfirming(false);
    }
    setShowConfirmModal(false);
    setConfirmAction(null);
    setSelectedAssessmentId(null);
    setDisapprovalReason('');
  };

  const handleCancel = () => {
    if (confirming) return;
    setShowConfirmModal(false);
    setConfirmAction(null);
    setSelectedAssessmentId(null);
    setDisapprovalReason('');
  };

  const handleApprove = async(assessmentId) => {
    try {
      const response = await axiosInstance.patch(`assessments/${assessmentId}`, { Status: 'Approved' });
      if (response.data.notification?.sent) toast.success('Assessment approved and notification sent.');
      else toast.warning('Assessment approved. Approval notification was not sent; check Email Configuration and SMTP settings.');
      await onRefresh?.();
    } catch (error) {
      console.log('Something wrong', error);
      toast.error('Failed to approve assessment');
    }
  };

  const handledisapprove = async(assessmentId, reason) => {
    try {
      const response = await axiosInstance.patch(`assessments/${assessmentId}`, { Status: 'Disapproved', disapprovalReason: reason.trim() });
      if (response.data.notification?.sent) toast.success('Assessment disapproved and Trace Agent notification sent.');
      else toast.warning(`Assessment disapproved, but the configured Trace Agent notification was not sent: ${response.data.notification?.reason || 'unknown delivery error'}.`);
      await onRefresh?.();
    } catch (error) {
      console.error('Failed to disapprove assessment:', error);
      toast.error(error.response?.data?.message || error.message || 'Failed to disapprove assessment');
    }
  }

  const viewAssessment = (item) => {
    localStorage.setItem('assessment', JSON.stringify(item));
    navigate('/assessment', { state: { assessment: item } });
  };
  
  // use effect
  useEffect(() => {
    setData(document.querySelectorAll("#allreview tbody tr"));
  }, [ assessments,language,user,id ]);

  // Active pagginarion
  activePag.current === 0 && chageData(0, sort);
  
  // paggination
  let paggination = Array(Math.ceil(data.length / sort))
    .fill()
    .map((_, i) => i + 1);

  // Active paggination & chage data
  const onClick = (i) => {
    activePag.current = i;
    chageData(activePag.current * sort, (activePag.current + 1) * sort);
    settest(i);
  };

  return (
    <div id="All" className="tab-pane">
      {/* Confirmation Modal */}
      <Modal show={showConfirmModal} onHide={handleCancel} centered>
        <Modal.Header closeButton={!confirming}>
          <Modal.Title>Confirm Action</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            Are you sure you want to {confirmAction === 'approve' ? 'approve' : 'disapprove'} this assessment?
          </p>
          {confirmAction === 'disapprove' && <div className="mb-2">
            <label className="form-label" htmlFor="assessment-disapproval-reason">Reason or correction requested (required)</label>
            <textarea id="assessment-disapproval-reason" className="form-control" rows={4} maxLength={2000}
              value={disapprovalReason} onChange={(event) => setDisapprovalReason(event.target.value)}
              placeholder="Describe what needs to be corrected. This will be included in the Trace Agent notification." />
            <small className="text-muted">{disapprovalReason.length}/2000 characters</small>
          </div>}
        </Modal.Body>
        <Modal.Footer>
          <button onClick={handleCancel} className="btn btn-secondary" disabled={confirming}>
            Cancel
          </button>
          <button 
            onClick={handleConfirm} 
            disabled={confirming}
            className={`btn ${confirmAction === 'approve' ? 'btn-primary' : 'btn-danger'}`}
          >
            <BusyLabel busy={confirming} busyText={confirmAction === 'approve' ? 'Approving…' : 'Disapproving…'}>Confirm</BusyLabel>
          </button>
        </Modal.Footer>
      </Modal>

      {/* Assessment Details Modal */}
      <Modal size="xl" show={assessment} onEscapeKeyDown={()=>setassessment(null)}>
        <Modal.Header>
            <h3>{assessment ? assessment.site_name : `--`}</h3>
            <Link onClick={()=>setassessment(null)} className="modal-dismiss">x</Link>
        </Modal.Header>
        <Modal.Body>
          <div className="row">
            {(headers || []).map((field) => assessment?.[field] !== undefined && assessment?.[field] !== null && assessment?.[field] !== '' ? (
              <div className="col-md-6 mb-3" key={field}>
                <strong>{field}</strong>
                <div>{String(assessment[field])}</div>
              </div>
            ) : null)}
          </div>
        </Modal.Body>
        <Modal.Footer>
        <button onClick={()=>setassessment(null)} className="btn btn-sm btn-warning">Close</button>
        </Modal.Footer>
      </Modal>

      <div className="table-responsive table-hover fs-14">
        <div id="allreview" className="dataTables_wrapper no-footer ">
          <table
            id="example2"
            className="table mb-4 dataTablesCard  fs-14 dataTable no-footer"
            role="grid"
            aria-describedby="example2_info"
          >
            <thead>
              <tr role="row">
                <th className="sorting">Site Name</th>
                <th className="sorting">Site Identification code</th>
                <th className="d-none d-lg-table-cell sorting">permit_type</th>
                <th
                  className="sorting" 
                >
                  {("Action")}
                </th>
                
              </tr>
            </thead>

            <tbody>
              {assessments.length === 0 ? <tr>
                <td className="pa-5 text-center font-w200" colSpan={4}>{t("There are no assessments to display.")}</td>
              </tr>
              : assessments.map( (doc, i) => <tr key={i} role="row" className="odd">
                <td>
                  <div className="media align-items-center">
                    <span>{ doc.site_name || "—" }</span>
                  </div>
                </td>
                <td>
                  <div className="media align-items-center">
                    <span>{ doc.site_code || "—" }</span>
                  </div>
                </td>
                <td className="d-none d-lg-table-cell">{doc.permit_type || "—"}</td>
                <td>
                  <div className="d-flex flex-column align-items-start gap-2">
                    <button type="button" onClick={() => viewAssessment(doc)} title="View Assessment Report" aria-label="View assessment" className="btn btn-primary light btn-sm px-4">
                      <FontAwesomeIcon icon={icon({ name: 'eye' })} />
                    </button>
                    {doc.Status === 'Approved' && (
                      <Link to={`/assessment-document-signing/${doc.id}`} className="btn btn-outline-primary btn-sm">
                        {isSupervisor(user) ? 'Sign & export PDF' : 'View report PDF'}
                      </Link>
                    )}
                    {(doc.canApprove && isSupervisor(user)) && (
                      <div className="d-flex gap-2">
                        {doc.Status === 'Approved' ? (
                          <span className="badge badge-success badge-lg">Approved</span>
                        ) : doc.Status === 'Disapproved' ? (
                          <span className="badge badge-danger badge-lg">Disapproved</span>
                        ) : (
                          <>
                            <button className="btn btn-primary btn-sm" onClick={() => openConfirmModal('approve', doc.id)}>Approve</button>
                            <button className="btn btn-danger btn-sm" onClick={() => openConfirmModal('disapprove', doc.id)}>Disapprove</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </td>
              </tr>)}
            </tbody>
          </table>

          <div className="d-sm-flex text-center justify-content-between align-items-center mt-3">
            <div className="dataTables_info">
              {t("Showing")} {activePag.current * sort + 1} {t("To")}{" "}
              {data.length > (activePag.current + 1) * sort
                ? (activePag.current + 1) * sort
                : data.length}{" "}
              {t("Of")} {data.length} {t("Entries")}
            </div>
            <div
              className="dataTables_paginate paging_simple_numbers"
              id="example2_paginate"
            >
              <Link
                className="paginate_button previous disabled"
                to=""
                onClick={() =>
                  activePag.current > 0 && onClick(activePag.current - 1)
                }
              >
                {t("Previous")}
              </Link>
              <span>
                {paggination.map((number, i) => (
                  <Link
                    key={i}
                    to=""
                    className={`paginate_button  ${
                      activePag.current === i ? "current" : ""
                    } `}
                    onClick={() => onClick(i)}
                  >
                    {number}
                  </Link>
                ))}
              </span>

              <Link
                className="paginate_button next"
                to=""
                onClick={() =>
                  activePag.current + 1 < paggination.length &&
                  onClick(activePag.current + 1)
                }
              >
               {t("Next")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AssessmentsTable;
