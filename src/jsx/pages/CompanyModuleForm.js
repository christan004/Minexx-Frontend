import React, { useState } from 'react';
import { Button, Form } from 'react-bootstrap';

export default function CompanyModuleForm({ catalog, company, onSave }) {
  const options = catalog.registered.filter(m => !company.modules.some(existing => existing.key === m.key));
  const [key, setKey] = useState(options[0]?.key || '');
  const [label, setLabel] = useState('');
  const [table, setTable] = useState('');
  const [idColumn, setIdColumn] = useState('');
  const [companyColumn, setCompanyColumn] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const source = catalog.tables.find(s => s.table === table);
  const existing = options.find(m => m.key === key);
  const chooseSource = value => {
    const next = catalog.tables.find(s => s.table === value);
    setTable(value);
    setIdColumn(next?.keyColumns[0] || '');
    setCompanyColumn(next?.companyColumns[0] || '');
  };
  const submit = async event => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(existing ? { moduleKey: key, table: existing.table } : { label, table, idColumn, companyColumn });
    } catch (e) { setError(e.response?.data?.message || 'Unable to add this module.'); }
    finally { setSaving(false); }
  };
  return <Form onSubmit={submit} className="border rounded p-3 mb-3">
    <fieldset disabled={saving}>
      <legend className="h5">Add module to {company.name}</legend>
      <Form.Group controlId="add-company-module" className="mb-2"><Form.Label>Module</Form.Label>
        <Form.Select value={key} onChange={e => setKey(e.target.value)}>{options.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}<option value="">Create a new module</option></Form.Select>
      </Form.Group>
      {existing ? <p>Source table: <strong>{existing.table}</strong> · Row key: {existing.idColumn}</p> : <>
        <Form.Group controlId="custom-module-name" className="mb-2"><Form.Label>Module name</Form.Label><Form.Control required maxLength={80} value={label} onChange={e => setLabel(e.target.value)} /></Form.Group>
        <Form.Group controlId="custom-source-table" className="mb-2"><Form.Label>Source table</Form.Label><Form.Select required value={table} onChange={e => chooseSource(e.target.value)}><option value="">Select a table</option>{catalog.tables.map(s => <option key={s.table}>{s.table}</option>)}</Form.Select></Form.Group>
        {source && <div className="row mb-2">{[
          ['Row key', 'custom-row-key', idColumn, setIdColumn, source.keyColumns],
          ['Company reference', 'custom-company-ref', companyColumn, setCompanyColumn, source.companyColumns],
        ].map(([title, id, value, update, columns]) => <Form.Group controlId={id} key={id} className="col-sm-6"><Form.Label>{title}</Form.Label><Form.Select required value={value} onChange={e => update(e.target.value)}>{columns.map(c => <option key={c}>{c}</option>)}</Form.Select></Form.Group>)}</div>}
      </>}
      {error && <div role="alert" className="alert alert-danger">{error}</div>}
      <Button type="submit" disabled={!existing && (!source || !label.trim() || idColumn === companyColumn)}>{saving ? 'Adding…' : 'Save module'}</Button>
    </fieldset>
  </Form>;
}
