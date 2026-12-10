import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SupervisorEditModal, ReplaceFileButton, AddDocumentButton } from './SupervisorEdit';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn(), warn: jest.fn() } }));

const form = {
  module: 'Production', recordId: 'P1', companyName: 'Example Mine', status: 'Approved', edits: [],
  fields: [{ name: 'Weight', value: '12.5', input: 'number', step: 'any' }, { name: 'Mineral type', value: 'Coltan', input: 'select', options: ['Coltan', 'Cassiterite'] }],
  files: [{ name: 'Picture', kind: 'image', value: 'Production_Images/P1.Picture.103649.jpg', stored: true, accept: 'image/png', maxBytes: 10 * 1024 * 1024 }],
};

beforeEach(() => {
  jest.clearAllMocks();
  global.URL.createObjectURL = jest.fn(() => 'blob:preview');
  global.URL.revokeObjectURL = jest.fn();
  api.get.mockImplementation(async (path) => path.endsWith('/edit-form') ? { data: { form } } : { data: new Blob(['x'], { type: 'image/jpeg' }) });
});

function open(onSaved = jest.fn(), onHide = jest.fn()) {
  render(<SupervisorEditModal show onHide={onHide} platform="3ts" moduleKey="production" recordId="P1" onSaved={onSaved} />);
  return { onSaved, onHide };
}

test('warns that a decided record goes back for approval and sends only changed fields', async () => {
  const { onSaved } = open();
  expect(await screen.findByText(/sends it back for approval/)).toBeInTheDocument();
  const save = screen.getByRole('button', { name: 'Save changes' });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Weight'), { target: { value: '13' } });
  api.post.mockResolvedValue({ data: { reopened: true, status: 'Pending Approval', notification: { sent: true } } });
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(api.post).toHaveBeenCalledWith('approval-workflow/3ts/production/P1/supervisor-edit', { changes: { Weight: '13' }, note: '' });
});

test('a replacement file is sent as multipart form data and shows upload progress', async () => {
  open();
  await screen.findByText('Picture');
  const image = new File([new Uint8Array([137, 80, 78, 71])], 'new.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Replace Picture'), { target: { files: [image] } });
  let finish;
  api.post.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Uploading and saving…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  const [, body] = api.post.mock.calls[0];
  expect(body).toBeInstanceOf(FormData);
  expect(body.get('file:Picture').name).toBe('new.png');
  expect(JSON.parse(body.get('changes'))).toEqual({});
  finish({ data: { reopened: true, status: 'Pending Approval' } });
  await waitFor(() => expect(screen.queryByText('Uploading and saving…')).toBeNull());
});

test('a file over the size limit is refused before upload', async () => {
  const { toast } = require('react-toastify');
  open();
  await screen.findByText('Picture');
  const big = new File(['x'], 'big.png', { type: 'image/png' });
  Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
  fireEvent.change(screen.getByLabelText('Replace Picture'), { target: { files: [big] } });
  expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/larger than 10 MB/));
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
});

test('a refused edit shows the server message', async () => {
  api.get.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Only a supervisor for this company and module can edit this record' } } });
  open();
  expect(await screen.findByText(/Only a supervisor for this company/)).toBeInTheDocument();
});

test('replacing one export document uploads only that file to the export record', async () => {
  const onSaved = jest.fn();
  render(<ReplaceFileButton platform="3ts" moduleKey="export" recordId="EXP 001" column="Bill of Lading" label="Bill of Lading" onSaved={onSaved} />);
  fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  const file = new File(['%PDF-1.4'], 'bol.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('New file for Bill of Lading'), { target: { files: [file] } });
  api.post.mockResolvedValue({ data: { reopened: true } });
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  const [path, body] = api.post.mock.calls[0];
  expect(path).toBe('approval-workflow/3ts/export/EXP%20001/supervisor-edit');
  expect(body.get('changes')).toBe('{}');
  expect(body.get('file:Bill of Lading').name).toBe('bol.pdf');
});

test('a missing KYC document is uploaded as a new company document', async () => {
  const onSaved = jest.fn();
  render(<AddDocumentButton platform="3ts" companyId="co 1" missingType="KYC" onSaved={onSaved} />);
  fireEvent.click(screen.getByRole('button', { name: /Upload/ }));
  const file = new File(['%PDF-1.4'], 'kyc.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('File for KYC'), { target: { files: [file] } });
  api.post.mockResolvedValue({ data: { recordId: 'ab12cd34', notification: { sent: true } } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Upload' }).pop());
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  const [path, body] = api.post.mock.calls[0];
  expect(path).toBe('approval-workflow/3ts/companies/co%201/documents');
  expect(body.get('document')).toBe('Other');
  expect(body.get('otherDocument')).toBe('KYC');
  expect(body.get('file:File').name).toBe('kyc.pdf');
});

test('an "Other" missing document needs a name before it can be uploaded', () => {
  render(<AddDocumentButton platform="3ts" companyId="co1" missingType="Other" />);
  fireEvent.click(screen.getByRole('button', { name: /Upload/ }));
  fireEvent.change(screen.getByLabelText('File for Other'), { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
  const upload = screen.getAllByRole('button', { name: 'Upload' }).pop();
  expect(upload).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Document name'), { target: { value: 'Trading License' } });
  expect(upload).not.toBeDisabled();
});

describe('AppSheet field types', () => {
  const appSheetForm = {
    ...form, module: 'Purchase', files: [],
    fields: [
      { name: 'Lot Status', type: 'Enum', input: 'select', value: 'Arrival', options: ['Arrival', 'Paid'] },
      { name: 'Payment Date', type: 'Date', input: 'date', value: '', showIf: { field: 'Lot Status', equals: 'Paid' } },
      { name: 'Supplier Name', type: 'Ref', input: 'select', value: 'm1', options: [{ value: 'm1', label: 'Kalima' }, { value: 'm2', label: 'Rubaya' }] },
      { name: 'Transport Method', type: 'EnumList', input: 'multiselect', value: ['Vehicle'], options: ['Vehicle', 'Boat'] },
      { name: 'Presence of ASI', type: 'Yes/No', input: 'yesno', value: 'FALSE' },
    ],
  };
  beforeEach(() => {
    api.get.mockImplementation(async () => ({ data: { form: appSheetForm } }));
    api.post.mockResolvedValue({ data: { reopened: false } });
  });

  test('a Ref shows the row names and sends the key', async () => {
    open();
    const supplier = await screen.findByLabelText('Supplier Name');
    expect(screen.getByRole('option', { name: 'Rubaya' })).toBeInTheDocument();
    fireEvent.change(supplier, { target: { value: 'm2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].changes).toEqual({ 'Supplier Name': 'm2' });
  });

  test('a field shown only for another field\'s value appears when that value is chosen', async () => {
    open();
    await screen.findByLabelText('Lot Status');
    expect(screen.queryByLabelText('Payment Date')).toBeNull();
    fireEvent.change(screen.getByLabelText('Lot Status'), { target: { value: 'Paid' } });
    expect(screen.getByLabelText('Payment Date')).toBeInTheDocument();
  });

  test('EnumList values are added and removed as a list; Yes/No sends TRUE or FALSE', async () => {
    open();
    await screen.findByLabelText('Transport Method');
    fireEvent.change(screen.getByLabelText('Transport Method'), { target: { value: 'Boat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Vehicle' }));
    fireEvent.change(screen.getByLabelText('Presence of ASI'), { target: { value: 'TRUE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].changes).toEqual({ 'Transport Method': ['Boat'], 'Presence of ASI': 'TRUE' });
  });
});
