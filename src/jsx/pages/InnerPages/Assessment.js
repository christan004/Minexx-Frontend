import React, { useContext, useEffect, useState } from 'react';
import { isSupervisor } from '../../../services/reviewAccess';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import { toast } from 'react-toastify';
import { ThemeContext } from '../../../context/ThemeContext';
import axiosInstance from '../../../services/AxiosInstance';
import { translations } from './AssessmentTranslation';

const sections = [
  ['Site information', ['site_name', 'site_code', 'province', 'district', 'territory', 'chiefdom', 'gps_latitude', 'gps_longitude', 'altitude_m']],
  ['Permits and ownership', ['permit_type', 'Mine/Concession Name', 'permit_number', 'permit_holder', 'cooperative_name', 'cooperative_reg_no', 'inspector_name']],
  ['Production', ['main_minerals', 'Grade', 'extraction_methods', 'miners_total', 'miners_men', 'miners_women', 'miners_registered', 'daily_production_kg', 'monthly_production_min_t', 'monthly_production_max_t', 'processing_methods', 'equipment_used']],
  // Each OECD factor: presence, details, then the report template's risk level and notes.
  ['Compliance and rights', ['armed_groups', 'illegal_taxation', 'child_labor', 'human_rights', 'security_support', 'corruption', 'money_laundering']
    .flatMap((factor) => [`${factor}_status`, `${factor}_status_details`, `${factor}_risk`, `${factor}_notes`])],
  ['Safety and traceability', ['ppe_status', 'ppe_findings', 'pit_stability_status', 'pit_stability_findings', 'chemicals_status', 'chemicals_findings', 'mine_water_status', 'mine_water_findings', 'emergency_status', 'emergency_findings', 'tagging_status', 'pit_register_status', 'transport_documents', 'fraud_indicators', 'compliance_level']],
  ['Conclusion and sign-off', ['agent_recommendations', 'evaluator_name', 'evaluator_title', 'evaluation_date', 'approver_name', 'approver_title', 'approval_date']]
];

// Report template fields that exist only where the database has their columns.
const OPTIONAL_FIELDS = new Set([
  ...['armed_groups', 'illegal_taxation', 'child_labor', 'human_rights', 'security_support', 'corruption', 'money_laundering'].flatMap((factor) => [`${factor}_risk`, `${factor}_notes`]),
  'agent_recommendations', 'evaluator_name', 'evaluator_title', 'evaluation_date', 'approver_name', 'approver_title', 'approval_date'
]);
const DATE_FIELDS = new Set(['evaluation_date', 'approval_date']);
const RISK_LEVELS = ['High', 'Medium', 'Low'];
const shownFields = (fields, record) => fields.filter((field) => !OPTIONAL_FIELDS.has(field) || Object.prototype.hasOwnProperty.call(record || {}, field));
const dateValue = (value) => (value ? String(value).slice(0, 10) : '');

const selectOptions = {
  permit_type: ['PE', 'PER', 'ZEA', 'NONE'],
  armed_groups_status: ['Yes', 'No'],
  illegal_taxation_status: ['Yes', 'No'],
  child_labor_status: ['Yes', 'No'],
  human_rights_status: ['Yes', 'No'],
  security_support_status: ['Yes', 'No'],
  corruption_status: ['Yes', 'No'],
  money_laundering_status: ['Yes', 'No'],
  ppe_status: ['Adequate', 'Partial', 'None'],
  pit_stability_status: ['Secure', 'At risk', 'Moderate', 'Critical'],
  chemicals_status: ['Controlled', 'Dangerous', 'None'],
  mine_water_status: ['Managed', 'Uncontrolled', 'Pollution', 'None'],
  emergency_status: ['Available', 'Absent'],
  tagging_status: ['Yes - Tagging Active', 'Partial', 'Not Deployed'],
  pit_register_status: ['Up-to-date register', 'Irregular', 'No register'],
  compliance_level: ['Green', 'Orange', 'Red'],
  ...Object.fromEntries(['armed_groups', 'illegal_taxation', 'child_labor', 'human_rights', 'security_support', 'corruption', 'money_laundering'].map((factor) => [`${factor}_risk`, RISK_LEVELS]))
};

const multiSelectOptions = {
  main_minerals: ['Cassiterite', 'Coltan', 'Wolframite', 'Copper/Cobalt'],
  extraction_methods: ['Underground Mining', 'Surface Mining or open pit', 'In situ leach', 'Placer Mining'],
  transport_documents: ['Official escort/LB', 'Minexx Tag sheets', 'Missing'],
  fraud_indicators: ['No anomalies', 'Weight discrepancy', 'Suspicious origin']
};

const labelFor = (field) => field === 'Mine/Concession Name'
  ? field
  : field.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

const Assessment = ({ language, country }) => {
  const t = (key) => translations[language]?.[key] || key;
  const { changeTitle } = useContext(ThemeContext);
  const location = useLocation();
  const { assessmentId: routeAssessmentId } = useParams();
  const [assessment, setAssessment] = useState(() => {
    if (routeAssessmentId) return { id: Number(routeAssessmentId) };
    if (location.state?.assessment) return location.state.assessment;
    try { return JSON.parse(localStorage.getItem('assessment') || 'null'); }
    catch (_) { return null; }
  });
  const [draft, setDraft] = useState({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const user = JSON.parse(localStorage.getItem('_authUsr') || '{}');
  const isApprover = isSupervisor(user);
  const canEditAssessment = isApprover || Boolean(assessment?.canEdit);
  const canResubmitAssessment = isApprover || Boolean(assessment?.canResubmit);
  const [loadingAssessment, setLoadingAssessment] = useState(Boolean(assessment?.id));
  const [finalized, setFinalized] = useState(false);

  useEffect(() => {
    if (!assessment?.id) { setLoadingAssessment(false); return; }
    let active = true;
    axiosInstance.get(`assessments/${assessment.id}`).then(async (response) => {
      if (!active) return;
      setAssessment(response.data.assessment);
      localStorage.setItem('assessment', JSON.stringify(response.data.assessment));
      if (String(response.data.assessment.Status || '').toLowerCase() === 'approved') {
        try {
          const signing = await axiosInstance.get(`assessment-document/${response.data.assessment.id}/signing-state`);
          if (active) setFinalized(Boolean(signing.data.workflow.canDownload));
        } catch (_) { /* Approval and read-only report access remain available if signing state is not initialized. */ }
      }
    }).catch((error) => {
      if (active) { setAssessment(null); toast.error(error.response?.data?.message || 'This assessment is unavailable.'); }
    }).finally(() => { if (active) setLoadingAssessment(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => { changeTitle(t('Assessment Details | Minexx')); }, [language, country]);

  const startEditing = () => {
    setDraft(Object.fromEntries(sections.flatMap(([, fields]) => shownFields(fields, assessment)).map((field) => [
      field,
      multiSelectOptions[field]
        ? String(assessment?.[field] ?? '').split(',').map((value) => value.trim()).filter(Boolean)
        : DATE_FIELDS.has(field) ? dateValue(assessment?.[field]) : assessment?.[field] ?? ''
    ])));
    setEditing(true);
  };

  const saveAssessment = async () => {
    if (!assessment?.id) {
      toast.error('This assessment has no record ID and cannot be updated. Reload the assessment list.');
      return;
    } 
    const changes = Object.fromEntries(Object.entries(draft).filter(([field, value]) => {
      const nextValue = Array.isArray(value) ? value.join(',') : value;
      const currentValue = Array.isArray(value)
        ? String(assessment[field] ?? '').split(',').map((item) => item.trim()).join(',')
        : DATE_FIELDS.has(field) ? dateValue(assessment[field]) : assessment[field] ?? '';
      return nextValue !== currentValue;
    }));
    const isTraceAgentResubmission = !isApprover && assessment.Status === 'Disapproved' && assessment.canResubmit;
    if (isTraceAgentResubmission) changes.Status = 'Pending';
    if (!Object.keys(changes).length) { setEditing(false); return; }
    setSaving(true);
    try {
      const response = await axiosInstance.patch(`assessments/${assessment.id}`, changes);
      const updated = response.data.assessment;
      setAssessment(updated);
      localStorage.setItem('assessment', JSON.stringify(updated));
      setEditing(false);
      if (isTraceAgentResubmission) {
        if (response.data.notification?.sent) toast.success('Assessment corrected and resubmitted. Supervisor notification sent.');
        else toast.warning('Assessment resubmitted, but the supervisor notification was not sent.');
      } else toast.success('Assessment updated successfully.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update assessment.');
    } finally { setSaving(false); }
  };

  const resubmitAssessment = async () => {
    if (!assessment?.id || !canResubmitAssessment || assessment.Status !== 'Disapproved') return;
    setSaving(true);
    try {
      const response = await axiosInstance.patch(`assessments/${assessment.id}`, { Status: 'Pending' });
      setAssessment(response.data.assessment);
      localStorage.setItem('assessment', JSON.stringify(response.data.assessment));
      if (response.data.notification?.sent) toast.success('Report resubmitted. Responsible Sourcing notification sent.');
      else toast.warning('Report returned to Pending. Responsible Sourcing notification was not sent; check Email Configuration and SMTP settings.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to resubmit this assessment.');
    } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="row page-titles"><ol className="breadcrumb">
        <li className="breadcrumb-item active"><Link to="/overview">{t('Dashboard')}</Link></li>
        <li className="breadcrumb-item"><Link to="/mines">{t('Mines')}</Link></li>
        <li className="breadcrumb-item">{t('AssessmentDetails')}</li>
      </ol></div>
      {loadingAssessment ? <div className="text-muted">Loading assessment…</div> : !assessment ? <div className="alert alert-warning">Assessment details are unavailable or have not been approved. Return to the mine and open an approved report.</div> : (
        <>
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h3>{assessment.site_name || t('Assessment Details')}</h3>
            <div className="d-flex gap-2 flex-wrap">
              {isApprover && String(assessment.Status || '').toLowerCase() === 'approved' && <Button as={Link} to={`/assessment-document-signing/${assessment.id}`} variant="outline-primary">Add E-Signature, Stamp &amp; Export PDF</Button>}
              {canEditAssessment && !editing && !finalized && <Button onClick={startEditing}>{!isApprover && assessment.Status === 'Disapproved' ? 'Correct assessment' : 'Edit assessment'}</Button>}
              {canResubmitAssessment && !editing && assessment.Status === 'Disapproved' && <Button variant="warning" onClick={resubmitAssessment} disabled={saving}>{saving ? 'Resubmitting…' : 'Resubmit for review'}</Button>}
              {isApprover && finalized && <span className="badge bg-success">Finalized .</span>}
              {canEditAssessment && editing && <div className="d-flex gap-2">
              <Button variant="secondary" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
              <Button onClick={saveAssessment} disabled={saving}>{saving ? 'Saving…' : !isApprover && assessment.Status === 'Disapproved' ? 'Save and resubmit' : 'Save changes'}</Button>
            </div>}
           
            </div>
          </div>
          {sections.map(([section, sectionFields]) => [section, shownFields(sectionFields, assessment)]).filter(([, fields]) => fields.length).map(([section, fields]) => <div className="card mb-3" key={section}>
            <div className="card-header"><h4 className="card-title mb-0">{t(section)}</h4></div>
            <div className="card-body"><div className="row">
              {fields.map((field) => <div className="col-md-6 mb-3" key={field}>
                <label className="form-label" htmlFor={`assessment-${field}`}>{t(labelFor(field))}</label>
                {editing ? multiSelectOptions[field] ? (
                  <>
                    <select id={`assessment-${field}`} className="form-select" multiple
                      value={draft[field] ?? []}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        [field]: Array.from(event.target.selectedOptions, (option) => option.value)
                      }))}>
                      {multiSelectOptions[field].map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                    <small className="text-muted">Select all that apply.</small>
                  </>
                ) : selectOptions[field] ? (
                  <select id={`assessment-${field}`} className="form-select" value={draft[field] ?? ''}
                    onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))}>
                    <option value="">Select an option</option>
                    {/* Keep a stored value that is not one of the listed options. */}
                    {draft[field] && !selectOptions[field].includes(draft[field]) && <option value={draft[field]}>{draft[field]}</option>}
                    {selectOptions[field].map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : DATE_FIELDS.has(field) ? (
                  <input id={`assessment-${field}`} type="date" className="form-control" value={draft[field] ?? ''}
                    onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))} />
                ) : (
                  <textarea id={`assessment-${field}`} className="form-control" rows={1}
                    value={draft[field] ?? ''} onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))} />
                ) : <div className="form-control-plaintext">{DATE_FIELDS.has(field) ? dateValue(assessment[field]) || '—' : assessment[field] ?? '—'}</div>}
              </div>)}
            </div></div>
          </div>)}
        </>
      )}
    </div>
  );
};

export default Assessment;
