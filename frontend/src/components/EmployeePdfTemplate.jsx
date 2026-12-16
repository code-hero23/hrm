import React from 'react';
import { getMediaUrl } from '../config';

const formatDate = (dateString) => {
  if (!dateString || dateString === 'N/A') return '—';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

const isNA = (val) => !val || val === 'N/A' || val === 'undefined';

const parseJsonSafe = (raw, fallback) => {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
};

const EmployeePdfTemplate = ({ printRef, employee, token = '' }) => {
  if (!employee) return null;

  const assetItems = [
    !isNA(employee.office_sim) &&
      `${employee.check_sim === 1 ? '[✓] ' : '[ ] '}Office SIM: ${employee.office_sim}${
        !isNA(employee.office_sim_date) ? ` (${formatDate(employee.office_sim_date)})` : ''
      }`,
    !isNA(employee.laptop_system) &&
      `${employee.check_laptop === 1 ? '[✓] ' : '[ ] '}Laptop/System: ${employee.laptop_system}${
        !isNA(employee.laptop_system_date) ? ` (${formatDate(employee.laptop_system_date)})` : ''
      }`,
    !isNA(employee.official_email_crm) &&
      `Official Email/CRM: ${employee.official_email_crm}${
        !isNA(employee.official_email_crm_date) ? ` (${employee.official_email_crm_date})` : ''
      }`,
    !isNA(employee.asset_official_mail) &&
      `${employee.check_official_mail === 1 ? '[✓] ' : '[ ] '}Official Mail ID: ${employee.asset_official_mail}`,
    !isNA(employee.asset_crm) &&
      `${employee.check_crm === 1 ? '[✓] ' : '[ ] '}CRM (Asset): ${employee.asset_crm}`,
    !isNA(employee.asset_peopledesk) &&
      `${employee.check_peopledesk === 1 ? '[✓] ' : '[ ] '}Peopledesk: ${employee.asset_peopledesk}`,
    !isNA(employee.asset_projects) &&
      `${employee.check_projects === 1 ? '[✓] ' : '[ ] '}Projects: ${employee.asset_projects}`,
    !isNA(employee.asset_id_card) &&
      `${employee.check_id_card === 1 ? '[✓] ' : '[ ] '}ID Card: ${employee.asset_id_card}`,
    !isNA(employee.asset_offer_letter) &&
      `${employee.check_offer_letter === 1 ? '[✓] ' : '[ ] '}Offer Letter: ${employee.asset_offer_letter}`
  ].filter(Boolean);

  const submittedDocs = Object.entries(parseJsonSafe(employee.documents_submitted, {}) || {});
  const previousJobs = (parseJsonSafe(employee.previous_employment, []) || []).filter(
    (job) => job && (job.company?.trim() || job.designation?.trim() || job.period?.trim())
  );
  const bgc = parseJsonSafe(employee.background_verification, {}) || {};
  const bgcRefs = (bgc.references || []).filter(
    (ref) => ref && (ref.name?.trim() || ref.designation?.trim() || ref.contact?.trim())
  );
  const lifecycleSteps = parseJsonSafe(employee.lifecycle_steps, []) || [];
  const lifecycleDone = lifecycleSteps.filter((s) => s.done).length;

  let sectionCounter = 1;
  const roman = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] || String(n);

  return (
    <div style={{ position: 'absolute', left: '-9999px', top: 0 }}>
      <div
        ref={printRef}
        className="pdf-print-root"
        style={{
          width: '210mm',
          padding: '6mm 10mm',
          background: 'white',
          color: 'black',
          fontFamily: 'serif',
          fontSize: '9pt',
          lineHeight: 1.32
        }}
      >
        <style>{`
          .pdf-print-root p { margin: 0 0 1mm 0; line-height: 1.32; }
          .pdf-print-root h3 { margin: 0 0 1.5mm 0; padding-bottom: 0.8mm; border-bottom: 1px solid #cbd5e1; font-size: 10.5pt; }
          .pdf-print-root .pdf-section { margin-bottom: 3.5mm; background: white; }
        `}</style>

        <div
          className="pdf-section"
          style={{ textAlign: 'center', borderBottom: '1.5px solid black', paddingBottom: '2.5mm' }}
        >
          <h1 style={{ fontSize: '18pt', margin: 0, lineHeight: 1.15 }}>ORBIX DESIGNS PRIVATE LIMITED</h1>
          <h2 style={{ fontSize: '11.5pt', margin: '1mm 0 0', letterSpacing: '1.5px' }}>OFFICIAL EMPLOYEE RECORD</h2>
          <p style={{ fontSize: '7.5pt', marginTop: '1mm', color: '#555' }}>
            DB Record ID: {employee.id} | System Entry: {new Date(employee.created_at).toLocaleString()}
          </p>
        </div>

        <div className="pdf-section" style={{ display: 'flex', gap: '6mm', alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <h3>{roman(sectionCounter++)}. PERSONAL INFORMATION</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8mm 4mm' }}>
              <p><strong>Full Name:</strong> {employee.full_name}</p>
              <p><strong>Gender:</strong> {employee.gender || '—'} &nbsp;|&nbsp; <strong>DOB:</strong> {formatDate(employee.dob)}</p>
              <p><strong>Father Name:</strong> {employee.father_name || employee.father_mother_name || '—'}</p>
              <p><strong>Mother Name:</strong> {employee.mother_name || '—'}</p>
              <p><strong>Blood Group:</strong> {employee.blood_group || '—'}</p>
              <p><strong>Marital Status:</strong> {employee.marital_status || '—'}{employee.wedding_date ? ` (${formatDate(employee.wedding_date)})` : ''}</p>
              <p><strong>Contact No:</strong> {employee.contact_number || '—'}</p>
              <p><strong>Personal Email:</strong> {employee.personal_email || '—'}</p>
            </div>
            <p style={{ marginTop: '1mm' }}><strong>Present Address:</strong> {employee.present_address || '—'}</p>
            <p><strong>Permanent Address:</strong> {employee.permanent_address || '—'}</p>
          </div>
          <div style={{ width: '31mm', textAlign: 'right', flexShrink: 0 }}>
            {employee.photo_path ? (
              <img
                src={getMediaUrl(employee.photo_path, token)}
                data-media-path={employee.photo_path}
                crossOrigin="anonymous"
                style={{ width: '30mm', height: '38mm', border: '1px solid black', objectFit: 'cover' }}
                alt=""
              />
            ) : (
              <div style={{ width: '30mm', height: '38mm', border: '1px solid black', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '7.5pt' }}>
                NO PHOTO
              </div>
            )}
          </div>
        </div>

        <div className="pdf-section">
          <h3>{roman(sectionCounter++)}. EMPLOYMENT DETAILS</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8mm 4mm' }}>
            <p><strong>Employee ID:</strong> {employee.employee_id || '—'}</p>
            <p><strong>File No:</strong> {employee.file_no || '—'}</p>
            <p><strong>Status:</strong> {employee.status || '—'}</p>
            <p><strong>Department:</strong> {employee.department || '—'}</p>
            <p><strong>Designation:</strong> {employee.designation || '—'}</p>
            <p><strong>Work Location:</strong> {employee.work_location || '—'}</p>
            <p><strong>Date of Joining:</strong> {formatDate(employee.date_of_joining)}</p>
            <p><strong>Official Join Date:</strong> {formatDate(employee.official_joining_date)}</p>
            <p style={{ gridColumn: '1 / -1' }}><strong>Reporting Manager:</strong> {employee.reporting_manager || '—'}</p>
          </div>
        </div>

        <div className="pdf-section">
          <h3>{roman(sectionCounter++)}. IDENTIFICATION & EMERGENCY CONTACT</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1mm 3mm', marginBottom: '1.5mm' }}>
            <p><strong>PAN:</strong> {employee.pan_number || '—'}</p>
            <p><strong>Aadhaar:</strong> {employee.aadhaar_number || '—'}</p>
            <p><strong>Other ID:</strong> {employee.other_id || '—'}</p>
          </div>
          <div style={{ background: '#f8fafc', padding: '2mm 3mm', border: '1px solid #e2e8f0', borderRadius: '3px', fontSize: '8.5pt' }}>
            <p>
              <strong>Emergency Contact:</strong> {employee.emergency_contact_name} ({employee.emergency_contact_relationship}) — <span style={{ color: '#2563eb' }}>{employee.emergency_contact_number}</span>
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1mm 3mm' }}>
              <p><strong>Father Mobile:</strong> {employee.father_mobile || employee.father_husband_number || '—'}</p>
              <p><strong>Mother Mobile:</strong> {employee.mother_mobile || employee.mother_wife_number || '—'}</p>
              <p><strong>Alternate No:</strong> {employee.alternate_number || '—'}</p>
            </div>
          </div>
          {employee.documents_passwords && (
            <p style={{ marginTop: '1mm', fontSize: '8.5pt', color: '#dc2626' }}>
              <strong>Document Passwords:</strong> {employee.documents_passwords}
            </p>
          )}
        </div>

        <div className="pdf-section">
          <h3>{roman(sectionCounter++)}. BANK & EDUCATION</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8mm 4mm' }}>
            <p><strong>Bank Name:</strong> {employee.bank_name || '—'}</p>
            <p><strong>Branch:</strong> {employee.branch || '—'}</p>
            <p><strong>A/C Holder:</strong> {employee.account_holder_name || '—'}</p>
            <p><strong>A/C No:</strong> {employee.account_number || '—'} &nbsp;|&nbsp; <strong>IFSC:</strong> {employee.ifsc_code || '—'}</p>
          </div>
          <p style={{ marginTop: '1mm' }}>
            <strong>Education:</strong> {employee.education_qualification || '—'} ({employee.year_of_passing || '—'}) — {employee.institute || '—'}
          </p>
        </div>

        {assetItems.length > 0 && (
          <div className="pdf-section">
            <h3>{roman(sectionCounter++)}. OFFICE ASSETS & IT SYSTEMS</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8mm 4mm', fontSize: '8.5pt' }}>
              {assetItems.map((item, idx) => (
                <p key={idx}>{item}</p>
              ))}
            </div>
          </div>
        )}

        {submittedDocs.length > 0 && (
          <div className="pdf-section">
            <h3>{roman(sectionCounter++)}. SUBMITTED DOCUMENTS</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1mm 3mm', fontSize: '8.5pt' }}>
              {submittedDocs.map(([key, value]) => (
                <div key={key}>• {key.replace(/_/g, ' ').toUpperCase()}: {value ? 'YES' : 'NO'}</div>
              ))}
            </div>
          </div>
        )}

        {previousJobs.length > 0 && (
          <div className="pdf-section">
            <h3>{roman(sectionCounter++)}. PREVIOUS EMPLOYMENT</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #e2e8f0', fontSize: '8.5pt' }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={{ border: '1px solid #ddd', padding: '1mm 2mm', textAlign: 'left' }}>Company</th>
                  <th style={{ border: '1px solid #ddd', padding: '1mm 2mm', textAlign: 'left' }}>Designation</th>
                  <th style={{ border: '1px solid #ddd', padding: '1mm 2mm', textAlign: 'left' }}>Period</th>
                </tr>
              </thead>
              <tbody>
                {previousJobs.map((job, idx) => (
                  <tr key={idx}>
                    <td style={{ border: '1px solid #ddd', padding: '1mm 2mm' }}>{job.company}</td>
                    <td style={{ border: '1px solid #ddd', padding: '1mm 2mm' }}>{job.designation}</td>
                    <td style={{ border: '1px solid #ddd', padding: '1mm 2mm' }}>{job.period}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pdf-section">
          <h3>{roman(sectionCounter++)}. BACKGROUND VERIFICATION</h3>
          <div style={{ fontSize: '8.5pt' }}>
            <p><strong>Verification Type:</strong> {bgc.has_experience ? 'EXPERIENCED' : 'FRESHER'}</p>
            {bgc.has_experience && bgc.company && (
              <>
                {bgc.company.manager_name && (
                  <p>
                    <strong>Reporting Manager:</strong> {bgc.company.manager_name} ({bgc.company.manager_contact}, {bgc.company.manager_email})
                  </p>
                )}
                {bgc.company.hr_name && (
                  <p>
                    <strong>HR:</strong> {bgc.company.hr_name} ({bgc.company.hr_contact}, {bgc.company.hr_email})
                  </p>
                )}
              </>
            )}
            {bgcRefs.map((ref, idx) => (
              <p key={idx}>
                <strong>REFERENCE {idx + 1}:</strong> {ref.name} ({ref.designation}) • {ref.contact}
              </p>
            ))}
            <p style={{ fontSize: '7.5pt', fontStyle: 'italic', color: '#555' }}>
              "Authorized company to contact references for verification purposes."
            </p>
          </div>
        </div>

        {lifecycleSteps.length > 0 && (
          <div className="pdf-section">
            <h3>{roman(sectionCounter++)}. ONBOARDING LIFECYCLE CHECKLIST</h3>
            <div style={{ fontSize: '8pt' }}>
              <p style={{ marginBottom: '1mm' }}>
                <strong>Completion:</strong> {lifecycleDone} / {lifecycleSteps.length} ({Math.round((lifecycleDone / lifecycleSteps.length) * 100)}%)
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8mm 3mm' }}>
                {lifecycleSteps.map((s, idx) => (
                  <div key={idx}>
                    {s.done ? '[✓] ' : '[ ] '}{s.title || s.label || s.name || `Step ${idx + 1}`}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="pdf-section" style={{ marginTop: '2mm' }}>
          <h3 style={{ borderBottom: '1.5px solid black', fontSize: '10.5pt' }}>
            {roman(sectionCounter++)}. DECLARATION & CONSENT
          </h3>
          <div style={{ fontSize: '7.8pt', textAlign: 'justify', lineHeight: 1.32 }}>
            <p>
              I, <strong>{employee.full_name}</strong>, residing at <strong>{employee.present_address}</strong>, hereby give my free, voluntary, specific, informed, and unconditional consent to ORBIX DESIGNS PRIVATE LIMITED for the purposes of employment, verification of documents, and data collection/processing.
            </p>
            <p>
              <strong>SCOPE:</strong> I authorize the collection/storage of personal and professional information, maintenance of records, internal sharing on a need-to-know basis, and verification of documents under the Information Technology Act, 2000 and Digital Personal Data Protection Act, 2023.
            </p>
            <p>
              <strong>POSH & EMPLOYEE TERMS:</strong> I acknowledge the Prevention of Sexual Harassment (POSH) Policy, Whistleblower Policy, and official Employee Terms & Conditions (Appointment, Training, Compensation, Confidentiality, Code of Conduct, and Termination) of Orbix Designs Pvt Ltd.
            </p>
            <div style={{ marginTop: '2.5mm', border: '1px solid black', padding: '2.5mm 3mm' }}>
              <p>
                <strong>FINAL DECLARATION:</strong> I declare that all information provided in this record is true and correct to the best of my knowledge; any misrepresentation may lead to disciplinary action including termination.
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '5mm' }}>
                <div style={{ textAlign: 'center' }}>
                  <p style={{ margin: 0, borderBottom: '1px solid black', minWidth: '40mm' }}>
                    {employee.signature_name || employee.full_name}
                  </p>
                  <p style={{ fontSize: '7pt', margin: '0.5mm 0 0' }}>Employee Digital Signature</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ margin: 0 }}>Date: {new Date().toLocaleDateString()}</p>
                </div>
              </div>
            </div>
          </div>
          <p style={{ marginTop: '2.5mm', textAlign: 'center', fontSize: '7.5pt', color: '#94a3b8' }}>
            End of Official Employee Record
          </p>
        </div>
      </div>
    </div>
  );
};

export default EmployeePdfTemplate;
