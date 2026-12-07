import {isReviewOwner, isSupervisor} from '../../../services/reviewAccess';
import {ReplaceFileButton} from '../../components/SupervisorEdit';
import {ReviewActions, useExportReview} from '../ExportReview';
import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Accordion, ListGroup, Nav, Tab } from 'react-bootstrap';
import { baseURL_ } from '../../../config'
import { toast } from 'react-toastify';
import { ThemeContext } from '../../../context/ThemeContext';
import { Logout } from '../../../store/actions/AuthActions';
import { useDispatch } from 'react-redux';
import axiosInstance from '../../../services/AxiosInstance';
import { Turtle, CheckCircle, X, XCircle } from 'lucide-react';
import { translations } from '../Events/Exporttranslation';
import BusyLabel from '../../components/BusyLabel';

// 3TS export document keys -> their Export table columns (same mapping as the API). A supervisor can replace these
// files; the new file is stored the AppSheet way. Note is text, not a file, so it is not listed.
const EXPORT_3TS_FILE_COLUMNS = {
  picture: 'Picture', itsciForms: 'All ITSCI forms', otherDocument: 'Other Document', transporterDocument: 'Transporter Document',
  asiDocument: 'ASI Document', rraExportDocument: 'RRA Export Document', rmbExportDocument: 'RMB Export Document',
  exporterApplicationDocument: 'Exporter Application Document', scannedExportDocuments: 'Scanned Export Documents',
  provisionalInvoice: 'Provisional Invoice', cargoReceipt: "Freight Forwarder's Cargo Receipt", packingReport: 'Alex Stewart Packing report',
  warehouseCert: 'Original Warehouse Certificate', insuranceCert: 'Certificate of insurance', billOfLanding: 'Bill of Lading',
  telex: 'Telex', c2: 'C2 Form', mineSheets: 'Mine Sheets', processingSheets: 'Processing Sheets',
  customsDeclaration: 'RRA Customs declaration', tagList: 'Tag list',
};

// Updated DocumentsList component with document availability checking
const DocumentsList = ({ documents, dashboard, exportId, language, country,user, reference }) => {
    const controls = useExportReview(reference);
    // Individual loading states for each document
    const [documentLoading, setDocumentLoading] = useState({});
    const [decisionBusy, setDecisionBusy] = useState(null); // {index, action} while approving/disapproving
    // Store file IDs separately, only fetch when needed
    const [fileIds, setFileIds] = useState({});
    // Store available documents information
    const [availableDocuments, setAvailableDocuments] = useState([]);
    // Loading state for initial available documents fetch
    const [loadingAvailability, setLoadingAvailability] = useState(true);
    
    const t = (key) => {
      if (!translations[language]) {
        console.warn(`Translation for language "${language}" not found`);
        return key;
      }
      return translations[language][key] || key;
    };
  
    // Create a normalized country value at component level
    const normalizedCountry = React.useMemo(() => {
      let result = country.trim();
      
      if (result.toLowerCase() === 'rwanda') {
          return '.Rwanda';
      } else {
          return result.replace(/^\.+|\.+$/g, '');
      }
    }, [country]);
  
    // Map field names based on document index
    const getFieldName = (index) => {
      // This should match your uploads array mapping in the main component
      if (dashboard === '3ts' && country === 'Libya') {
        const fieldNames = [
          'invoice',
          'loadingPermission',
          'assayReport',
          'loadingCertificate',
          'slopCertificate',
          'ullageReport',
          'obqReport',
          'bunkerReport',
          'bol',
          'cargoManifest',
          'certificateOfOrigin',
          'veritas'
        ];
        return fieldNames[index] || null;
      } else if (dashboard === '3ts') {
        const fieldNames = [
          'provisionalInvoice',
          'cargoReceipt',
          'exporterApplicationDocument',
          'scannedExportDocuments',
          'asiDocument',
          'packingReport',
          'rraExportDocument',
          'rmbExportDocument',
          'otherDocument',
          'warehouseCert',
          'insuranceCert',
          'billOfLanding',
          'c2',
          'mineSheets',
          'processingSheets',
          'customsDeclaration',
          'tagList',           
          'transporterDocument', 'picture', 'itsciForms', 'note', 'telex'
        ];
        return fieldNames[index] || null;
      } else {
        const fieldNames = [
          'provisionalInvoice',
          'packingReport',
          'note',
          'scannedExportDocuments',
          'otherDocument',
          'customsDeclaration',
          'exporterApplicationDocument',
        ];
        return fieldNames[index] || null;
      }
    };
    const getDocumentInfo = (fieldName) => {
  const dbFieldName = getDbFieldName(fieldName);
  return availableDocuments.find(doc => 
    doc.fieldName === fieldName || 
    doc.fieldName === dbFieldName || 
    doc.dbFieldName === fieldName || 
    doc.dbFieldName === dbFieldName
  );
};
    
    // Map field names to dbFieldNames for better matching with available documents
    const getDbFieldName = (fieldName) => {
      if (country === 'Libya' && dashboard === '3ts') {
        const mappings = {
          'invoice': 'Invoice',
          'loadingPermission': 'Loading Permission',
          'assayReport': 'Assay Report from Refinery',
          'loadingCertificate': 'Loading Certificate',
          'slopCertificate': 'Slop Certificate',
          'ullageReport': 'Ullage Report',
          'obqReport': 'OBQ Report',
          'bunkerReport': 'Bunker inspection Report',
          'bol': 'BOL',
          'cargoManifest': 'Cargo Manifest',
          'certificateOfOrigin': 'Certificate of Origin',
          'veritas': 'Testing report from Veritas'
        };
        return mappings[fieldName] || fieldName;
      } else {
        const mappings = {
          'provisionalInvoice': 'ProvisionalInvoice',
          'cargoReceipt': 'CargoReceipt',
          'exporterApplicationDocument': 'ExporterApplicationDocument',
          'scannedExportDocuments': 'ScannedExportDocuments',
          'asiDocument': 'AsiDocument',
          'packingReport': 'PackingReport',
          'rraExportDocument': 'RraExportDocument',
          'rmbExportDocument': 'RmbExportDocument',
          'otherDocument': 'OtherDocument',
          'warehouseCert': 'WarehouseCert',
          'insuranceCert': 'InsuranceCert',
          'billOfLanding': 'BillOfLanding',
          'c2': 'C2',
          'mineSheets': 'MineSheets',
          'processingSheets': 'ProcessingSheets',
          'customsDeclaration': 'CustomsDeclaration',
          'tagList': 'TagList',
          'transporterDocument': 'TransporterDocument',
          'note': 'Note'
        };
        return mappings[fieldName] || fieldName;
      }
    };
  
    // Fetch available documents when component mounts
    useEffect(() => {
      const fetchAvailableDocuments = async () => {
        setLoadingAvailability(true);
        try {
          console.log(`Fetching available documents for export ID ${encodeURIComponent(exportId)}`);
          const response = await axiosInstance.get(`/exports/available/${encodeURIComponent(exportId)}`, {
            params: { 
              country: normalizedCountry
            }
          });
          
          if (response.data.success && response.data.document && response.data.document.availableDocuments) {
            console.log('Available documents:', response.data.document.availableDocuments);
            setAvailableDocuments(response.data.document.availableDocuments);
            
            // Create a map of all field names we use in our component
            const allFieldNames = Array.from({ length: documents.length }, (_, i) => getFieldName(i));
            const initialFileIds = {};
            
            // For each field name we care about, check if it exists in the available documents
            allFieldNames.forEach(fieldName => {
              if (!fieldName) return;
              
              const dbFieldName = getDbFieldName(fieldName);
              const docExists = response.data.document.availableDocuments.some(doc => 
                doc.fieldName === fieldName || 
                doc.fieldName === dbFieldName || 
                doc.dbFieldName === fieldName || 
                doc.dbFieldName === dbFieldName
              );
              
              // Set as undefined if exists (to be fetched later) or null if doesn't exist
              initialFileIds[fieldName] = docExists ? undefined : null;
            });
            
            console.log('Initial document availability map:', initialFileIds);
            setFileIds(initialFileIds);
          } else {
            console.warn('No available documents found or unexpected response format:', response.data);
          }
        } catch (error) {
          console.error('Error fetching available documents:', error);
          console.log(error.response?.data?.message || `${t("ErrorFetchingDocuments")}`);
        } finally {
          setLoadingAvailability(false);
        }
      };
      
      if (exportId) {
        fetchAvailableDocuments();
      }
    }, [exportId, normalizedCountry, documents]);
  
    // Check if a document exists in the available documents list
    const isDocumentAvailable = (fieldName) => {
      // First check if we've directly set it in fileIds already
      if (fileIds[fieldName] !== undefined) {
        return fileIds[fieldName] !== null;
      }
      
      // Otherwise check in the availableDocuments list
      return Boolean(getDocumentInfo(fieldName));
    };
  
    // Get file ID for a document - always use /exportsfield endpoint
    const getFileId = async (index, fieldName) => {
      console.log(`getFileId called for index ${index}, fieldName ${fieldName}, exportId ${encodeURIComponent(exportId)},`);
      
      // If we already have the file ID from a previous call, use it
      if (fileIds[fieldName] && fileIds[fieldName] !== undefined) {
        console.log(`Using cached fileId for ${fieldName}: ${fileIds[fieldName]}`);
        return fileIds[fieldName];
      }
      
      // If document doesn't exist according to availability check, don't fetch
      if (fileIds[fieldName] === null && !controls.review?.items.some(item => item.key === fieldName && item.status !== "Not Uploaded")) {
        console.log(`Document ${fieldName} already known to not exist`);
        return null;
      }
      
      // If document availability is unknown or we know it exists but need the ID,
      // make the API call to /exportsfield to get the actual file ID
      
      // If not found in available documents, need to fetch from API
      setDocumentLoading(prev => ({
        ...prev,
        [index]: true
      }));
      
      try {
        console.log(`Making API request to: /exportsfield/${encodeURIComponent(exportId)}`);
        const response = await axiosInstance.get(`/exportsfield/${encodeURIComponent(exportId)}`, {
          params: { 
            field: fieldName,
            country: normalizedCountry
          }
        });
        
        console.log(`API response received:`, response.data);
        
        if (response.data.success && response.data.export && 
            response.data.export.fileId) {
          
          const fileContent = response.data.export.fileContent;
          console.log(`File content found: ${fileContent}`);
          
          setFileIds(prev => ({
            ...prev,
            [fieldName]: fileContent
          }));
          
          return fileContent;
        } else {
          console.warn(`Document not found for ${fieldName}:`, response.data);
          console.log(`${t("DocumentNotFound")}: ${documents[index]}`);
          
          setFileIds(prev => ({
            ...prev,
            [fieldName]: null
          }));
          
          return null;
        }
      } catch (error) {
        console.error('Error fetching file ID:', error);
        
        console.log(error.response?.data?.message || `${t("ErrorFetchingDocument")}`);
        
        setFileIds(prev => ({
          ...prev,
          [fieldName]: null
        }));
        
        return null;
      } finally {
        setDocumentLoading(prev => ({
          ...prev,
          [index]: false
        }));
      }
    };
    //handle Approve Document
 const handleApprove = async (fieldName, index) => {
  setDecisionBusy({ index, action: 'approve' });
  setDocumentLoading(prev => ({
    ...prev,
    [index]: true
  }));
  
  try {
    const response = await axiosInstance.post(
      `approve/exportfield/${encodeURIComponent(exportId)}?field=${fieldName}`,
      {}
    );
    toast.success("Document approved successfully");
    
    // Force a full page reload after a short delay
    setTimeout(() => {
      window.location.reload();
    }, 1000);
    
  } catch (error) {
    toast.error(error.response?.data?.message || "Something went wrong");
    console.error(`Error approving document for ${fieldName}:`, error);
    setDecisionBusy(null);
    
    setDocumentLoading(prev => ({
      ...prev,
      [index]: false
    }));
  }
};

const handleDisapprove = async (fieldName, index) => {
  setDecisionBusy({ index, action: 'disapprove' });
  setDocumentLoading(prev => ({
    ...prev,
    [index]: true
  }));
  
  try {
    await axiosInstance.post(
      `disapprove/exportfield/${encodeURIComponent(exportId)}?field=${fieldName}&country=${normalizedCountry}` // ← removed baseURL_
    );
    toast.success("Document disapproved successfully");
    setTimeout(() => window.location.reload(), 1000);
  } catch (error) {
    toast.error(error.response?.data?.message || "Something went wrong");
    console.error(`Error disapproving document for ${fieldName}:`, error);
    setDocumentLoading(prev => ({ ...prev, [index]: false }));
    setDecisionBusy(null);
  }
};
    // Handle view document action
    const handleViewDocument = async (index) => {
      const fieldName = getFieldName(index);
      if (!fieldName) return;
      
      try {
        const fileId = await getFileId(index, fieldName);
        
        if (fileId) {
          window.open(`https://drive.google.com/file/d/${fileId}/preview`, '_blank');
        } else {
          await openStoredFile(index, fieldName, false);
        }
      } catch (error) {
        console.error(`Error in handleViewDocument for ${fieldName}:`, error);
      }
    };
    
    // Handle download document action
    const handleDownloadDocument = async (index) => {
      const fieldName = getFieldName(index);
      if (!fieldName) return;
      
      const fileId = await getFileId(index, fieldName);
      if (fileId) {
        window.open(`https://drive.usercontent.google.com/download?id=${fileId}&export=download&authuser=0`, '_blank');
      } else {
        await openStoredFile(index, fieldName, true);
      }
    };

    // Files not (yet) in Google Drive, e.g. just replaced by a supervisor, are read straight from the AppSheet bucket.
    const openStoredFile = async (index, fieldName, download) => {
      const tab = download ? null : window.open('', '_blank');
      setDocumentLoading(prev => ({ ...prev, [index]: true }));
      try {
        const response = await axiosInstance.get(`/exportsfile/${encodeURIComponent(exportId)}`, {
          params: { field: fieldName, country: normalizedCountry },
          responseType: 'blob',
        });
        const url = URL.createObjectURL(response.data);
        if (download) {
          const link = window.document.createElement('a');
          const disposition = response.headers?.['content-disposition'] || '';
          link.href = url;
          link.download = (disposition.match(/filename="([^"]+)"/) || [])[1] || fieldName;
          link.click();
        } else if (tab) {
          tab.location.href = url;
        } else {
          window.open(url, '_blank');
        }
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (error) {
        if (tab) tab.close();
        toast.error(`${t("DocumentNotFound")}: ${documents[index]}`);
      } finally {
        setDocumentLoading(prev => ({ ...prev, [index]: false }));
      }
    };

    // Supervisors can replace a 3TS export document (not Libya oil exports, which have no approval workflow).
    const canReplaceFiles = dashboard === '3ts' && country !== 'Libya' && Boolean(reference) && isSupervisor(user);
    const replaceButton = (fieldName, label, hasFile) => {
      const column = EXPORT_3TS_FILE_COLUMNS[fieldName];
      if (!canReplaceFiles || !column) return null;
      return <ReplaceFileButton platform="3ts" moduleKey="export" recordId={reference} column={column} label={label}
        kind={fieldName === 'picture' ? 'image' : 'document'} hasFile={hasFile} className="btn-sm"
        onSaved={() => setTimeout(() => window.location.reload(), 800)} />;
    };
  
    if (loadingAvailability) {
      return (
        <div className="text-center py-4">
          <div className="spinner-border text-primary" role="status">
            <span className="sr-only">Loading...</span>
          </div>
          <p className="mt-2">{t("CheckingDocumentAvailability")}</p>
        </div>
      );
    }
  
    return (
      <ListGroup>
        {documents.map((document, index) => {
          const fieldName = getFieldName(index);
          const item = controls.review?.items.find(entry => entry.key === fieldName);
          const documentAvailable = isDocumentAvailable(fieldName) || Boolean(item && item.status !== 'Not Uploaded');
          if (reference && ['picture', 'itsciForms', 'note', 'telex'].includes(fieldName) && !documentAvailable) return null;
           const documentInfo = getDocumentInfo(fieldName); // Get full document info
          
          return (
            <ListGroup.Item key={index} className="d-flex justify-content-between align-items-center">
              <span className="accordion-body">
                {document}
                {documentAvailable && <CheckCircle color="green" size={24} className="ms-2" />}
                {!documentAvailable && <XCircle color="red" size={24} className="ms-2" />}
              </span>
              <div className="d-flex flex-wrap align-items-center justify-content-end gap-2">
                {documentLoading[index] ? (
                  <div className="spinner-border spinner-border-sm text-primary" role="status">
                    <span className="sr-only">Loading...</span>
                  </div>
                  ) : documentAvailable ? (
              <>
                <button
                  className="btn btn-info"
                  onClick={() => handleViewDocument(index)}
                >
                  {t("View")}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => handleDownloadDocument(index)}
                >
                  {t("Download")}
                </button>
                {item && <ReviewActions item={item} {...controls} t={t} />}
                {replaceButton(fieldName, document, true)}
                {dashboard !== "3ts" && isReviewOwner(user) && (
                  documentInfo?.status !== "Approved" ? (
                    <>
                      <button
                        className="btn btn-secondary"
                        disabled={Boolean(decisionBusy)}
                        onClick={() => handleApprove(fieldName,index)}
                      >
                        <BusyLabel busy={decisionBusy?.index === index && decisionBusy.action === 'approve'} busyText={t("Approving…")}>{t("Approve")}</BusyLabel>
                      </button>
                      <button
                        className="btn btn-danger"
                        disabled={Boolean(decisionBusy)}
                        onClick={() => handleDisapprove(fieldName,index)}
                      >
                        <BusyLabel busy={decisionBusy?.index === index && decisionBusy.action === 'disapprove'} busyText={t("Disapproving…")}>{t("Disapprove")}</BusyLabel>
                      </button>
                    </>
                  ) : (
                    <span className="badge bg-success">{t("Approved")}</span>
                  )
                )}
              </>
            ) : (
              <>
                <button
                  className="btn btn-danger"
                  disabled
                >
                  {t("Missing")}
                </button>
                {replaceButton(fieldName, document, false)}
              </>
            )}
              </div>
            </ListGroup.Item>
          );
        })}
      </ListGroup>
    );
  };

// Main Export component
const Export = ({ country, language }) => { 
    const { id } = useParams()
    const navigate = useNavigate()
    const dispatch = useDispatch()
    const { changeTitle } = useContext(ThemeContext)
    const access = localStorage.getItem(`_dash`) || '3ts'
    const [ export_ , setexport_] = useState()
    const [loading, setLoading] = useState(true);
    const [document, setdocument] = useState(0)
    const user = JSON.parse(localStorage.getItem(`_authUsr`))
    
    const t = (key) => {
        if (!translations[language]) {
          console.warn(`Translation for language "${language}" not found`);
          return key;
        }
        return translations[language][key] || key;
    };

    // Move normalizedCountry calculation to component level using useMemo
    const normalizedCountry = React.useMemo(() => {
        let result = country.trim();
        
        if (result.toLowerCase() === 'rwanda') {
            return '.Rwanda';
        } else {
            return result.replace(/^\.+|\.+$/g, '');
        }
    }, [country]);

    const documents = access === "3ts" ? (
      country === "Libya" ? [
        t("Invoice"),
        t("LoadingPermission"),
        t("AssayReportFromRefinery"),
        t("LoadingCertificate"),
        t("SlopCertificate"),
        t("UllageReport"),
        t("OBQReport"),
        t("BunkerInspectionReport"),
        t("BillOfLading"),
        t("CargoManifest"),
        t("CertificateOfOrigin"),
        t("TestingReportFromVeritas")
      ] : [
        t("ProvisionalInvoice"),
        t("FreightForwarderCargoReceipt"),
        t("OtherExporterDocuments"),
        t("OtherScannedExporterDocuments"),
        t("AlexStewartCertificateOfAssay"),
        t("AlexStewartPackingReport"),
        t("CertificateOfOrigin"),
        t("ICGLRCertificate"),
        t("InlandTransportation"),
        t("OriginalWarehouseCertificate"),
        t("CertificateOfInsurance"),
        t("BillOfLading"),
        country === "DRC" ? t("C1Form") : t("C2Form"),
        t("MineSheets"),
        t("ProcessingSheets"),
      (country !== "DRC" ?  t("RRACustomsDeclaration") : t("DGDACustomsDeclaration")),
        t("TagList"),
        t("OtherTransporterDocument"),
        t("Picture"), t("All ITSCI forms"), t("Note"), t("Telex"),
      ]
    ) : [
      t("ExporterInvoice"),
      t("PackingList"),
      t("NonNarcoticsNote"),
      t("EssayReport"),
      t("ProofOfPayment"),
      t("CopyOfCustomsDeclaration"),
      t("ExportApproval")
    ];
    
    let eid = null;
    
    const getExport = async () => {
        if (eid == null) {
           // toast.info("Getting Export details...")
        }
        eid = id;
        
        try {
            const response = await axiosInstance.get(`exports/${encodeURIComponent(id)}`,
                {
                    params:
                    {
                        country: normalizedCountry
                    }
                });
            setexport_(response.data.export);
            changeTitle(`Shipment: ${response.data.export?.exportationID || "--"}`);
        } catch (err) {
            try {
                if (err.response.code === 403) {
                    dispatch(Logout(navigate));
                } else {
                    console.log(err.response.message);
                }
            } catch (e) {
                console.log(err.message);
            }
        } finally {
            setLoading(false);
        }
    };
    
    useEffect(() => {
        getExport();
    }, [id, country, language, normalizedCountry]);

    const handleDocumentChange = (index) => {
        setdocument(index);
    };

    return (
        <div>
            <div className="row page-titles">
                <ol className="breadcrumb">
                    <li className="breadcrumb-item active"><Link to={"#"}> {t('Dashboard')}</Link></li>
                    <li className="breadcrumb-item"><Link to={`/exports`}> {t('Exports')}</Link></li>
                    <li className="breadcrumb-item"><Link to={""}> Shipment: {export_?.shipmentNumber || 'Export ID MISSING'}</Link></li>
                </ol>
            </div>
            {loading ? (
                <div className="row">
                    <div className="col-xl-12">
                        <div className="card">
                            <div className="card-body text-center py-5">
                                <div className="spinner-border text-primary" role="status">
                                    <span className="sr-only">Loading...</span>
                                </div>
                                
                            </div>
                        </div>
                    </div>
                </div>
            ) : (
            <div className="row">
                <Tab.Container defaultActiveKey="basic">
                    <div className='colxl-12'>
                        <div className="card">
                            <div className="card-body px-4 py-3 py-md-2">
                                <div className="row align-items-center">
                                    <div className="col-sm-12 col-md-7">
                                        <Nav as="ul" className="nav nav-pills review-tab" role="tablist">
                                            <Nav.Item as="li" className="nav-item">
                                                <Nav.Link className="nav-link  px-2 px-lg-3"  to="#basic" role="tab" eventKey="basic">
                                                {t('ShipmentDetails')}
                                                </Nav.Link>
                                            </Nav.Item>
                                            <Nav.Item as="li" className="nav-item">
                                                <Nav.Link className="nav-link px-2 px-lg-3" to="#documents" role="tab" eventKey="documents">
                                                    {t("Documents")}
                                                </Nav.Link>
                                            </Nav.Item>
                                           
                                        </Nav>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="col-xl-12 col-xxl-12">
                        <Tab.Content>
                            <Tab.Pane eventKey="basic" id='basic'>
                                <div className='card'>
                                    <div className='card-body'>
                                        <Accordion className="accordion accordion-primary" defaultActiveKey="exportation">
                                            <Accordion.Item className="accordion-item" key="exportation" eventKey="exportation">
                                                <Accordion.Header className="accordion-header rounded-lg">
                                                {t("ExportationDetails")}
                                                </Accordion.Header>
                                                <Accordion.Collapse eventKey={`exportation`}>
                                                    <div className="accordion-body">
                                                        <div className='row'>
                                                            <div className='col-lg-6'>
                                                                <img src={export_?.picture ? `https://lh3.googleusercontent.com/d/${export_?.picture}=w2160?authuser=0` : 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQx4xrkRCeiKCPwkflbkXd11W_2fzx34RemdWXmv8TXYWLT2SGtLfkqFCyBb_CBoNcNVBc&usqp=CAU'} alt='' width={'100%'} height={600} style={{ objectFit: 'cover' }} className='rounded'/>
                                                            </div>
                                                            <div className='col-lg-6'>
                                                                { export_?.exportationID ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("ExportationID")}</h4>
                                                                        <Link className="text-black">{export_?.exportationID || `--`}</Link>
                                                                    </>
                                                                : <></> }

                                                                { export_?.date ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("ExportationDate")}</h4>
                                                                        <Link className="text-black">
                                                                        {export_?.date
                                                                          ? (typeof export_.date.toDate === 'function'
                                                                              ? export_.date.toDate().toLocaleDateString()
                                                                              : export_.date)
                                                                          : '--'}
                                                                      </Link>
                                                                    </>
                                                                : <></> }
                                                            
                                                                { export_?.mineral ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("MineralType")}</h4>
                                                                        <Link className="text-black">{export_?.mineral || `--`}</Link>
                                                                    </>
                                                                : <></> }
                                                                
                                                                { export_?.grade ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("Grade")}</h4>
                                                                        <Link className="text-black">{export_?.grade || `--`}</Link>
                                                                    </>
                                                                : <></> }
                                                                
                                                                { export_?.netWeight ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("NetWeight")}</h4>
                                                                        <Link className="text-black">{access === '3ts' ? export_?.netWeight : (export_?.netWeight/1000).toFixed(2) || `--`} kg</Link>
                                                                    </>
                                                                : <></> }
                                                                
                                                                { export_?.grossWeight ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("GrossWeight")}</h4>
                                                                        <Link className="text-black">{export_?.grossWeight || `--`} kg</Link>
                                                                    </>
                                                                : <></> }
                                                                
                                                                { export_?.tags ?
                                                                    <>
                                                                        <h4 className="text-primary mb-2 mt-4">{t("NumberOfTags")}</h4>
                                                                        <Link className="text-black">{export_?.tags || 0}</Link>
                                                                    </>
                                                                : <></> }
                                                            </div>
                                                        </div>
                                                    </div>
                                                </Accordion.Collapse>
                                            </Accordion.Item>
                                            { export_?.link ? <Accordion.Item className="accordion-item" key="transport" eventKey="shipment">
                                                <Accordion.Header className="accordion-header rounded-lg">
                                                {t("ShipmentTracking")}
                                                </Accordion.Header>
                                                <Accordion.Collapse eventKey={`shipment`}>
                                                    <div className="accordion-body"><a target="_blank" href={`${export_?.link}`} className='text-primary' rel="noreferrer">Click here to Track the Shipment</a></div>
                                                </Accordion.Collapse>
                                            </Accordion.Item> : null }
                                            
                                            <Accordion.Item className="accordion-item" key="transport" eventKey="transport">
                                                <Accordion.Header className="accordion-header rounded-lg">
                                                {t("TransportDetails")}
                                                </Accordion.Header>
                                                <Accordion.Collapse eventKey={`transport`}>
                                                    <div className="accordion-body">
                                                        { export_?.destination ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("Destination")}</h4>
                                                                <Link className="text-black">{export_?.destination || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                    
                                                        { export_?.itinerary ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("Itinerary")}</h4>
                                                                <Link className="text-black">{export_?.itinerary || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.shipmentNumber ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("ShipmentNumber")}</h4>
                                                                <Link className="text-black">{export_?.shipmentNumber || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.exportCert ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">Export Certificate Number</h4>
                                                                <Link className="text-black">{export_?.exportCert || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                                
                                                        { export_?.rraCert ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">RRA certificate Number</h4>
                                                                <Link className="text-black">{export_?.rraCert || `N/A`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.transporter ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("Transporter")}</h4>
                                                                <Link className="text-black">{export_?.transporter || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.driverID ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">Driver ID Number</h4>
                                                                <Link className="text-black">{export_?.driverID || `Missing`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.truckFrontPlate ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("TruckFrontPlate")}</h4>
                                                                <Link className="text-black">{export_?.truckFrontPlate || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                        
                                                        { export_?.truckBackPlate ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("TruckBackPlate")}</h4>
                                                                <Link className="text-black">{export_?.truckBackPlate || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                    </div>
                                                </Accordion.Collapse>
                                            </Accordion.Item>
                                            <Accordion.Item className="accordion-item" key="representatives" eventKey="representatives">
                                                <Accordion.Header className="accordion-header rounded-lg">
                                                {t("RepresentativesDetails")}
                                                </Accordion.Header>
                                                <Accordion.Collapse eventKey={`representatives`}>
                                                    <div className="accordion-body">
                                                        { export_?.rmbRep ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("RMBRepresentative")}</h4>
                                                                <Link className="text-black">{export_?.rmbRep || `--`}</Link>
                                                            </>
                                                        : <></> }

                                                        { export_?.exportRep ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("ExporterRepresentative")}</h4>
                                                                <Link className="text-black">{export_?.exportRep || `--`}</Link>
                                                            </>
                                                        : <></> }

                                                        { export_?.traceabilityAgent ?
                                                            <>
                                                                <h4 className="text-primary mb-2 mt-4">{t("TraceabilityAgent")}</h4>
                                                                <Link className="text-black">{export_?.traceabilityAgent || `--`}</Link>
                                                            </>
                                                        : <></> }
                                                    </div>
                                                </Accordion.Collapse>
                                            </Accordion.Item>
                                        </Accordion>
                                    </div>
                                </div>
                            </Tab.Pane>
                            
                            <Tab.Pane eventKey="documents" id='documents'>
                                <div className="card">
                                    <div className="card-body">
                                        {loading ? (
                                            <div className="text-center py-5">
                                                <div className="spinner-border text-primary" role="status">
                                                    <span className="sr-only">Loading...</span>
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <h4 className="mb-4">{t("Documents")}</h4>
                                                
                                                <DocumentsList
                                                    reference={access === "3ts" && country !== "Libya" ? export_?.exportationID : null}
                                                    documents={documents} 
                                                    dashboard={access} 
                                                    user={user}
                                                    exportId={id} 
                                                    language={language}
                                                    country={country}
                                                />
                                            </>
                                        )}
                                    </div>
                                </div>
                            </Tab.Pane>
                            
                           
                        </Tab.Content>
                    </div>
                </Tab.Container>
            </div>
            )}
        </div>
    );
};

export default Export;
