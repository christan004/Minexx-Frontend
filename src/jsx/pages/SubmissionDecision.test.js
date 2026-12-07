import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SubmissionDecision from './SubmissionDecision';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({patch: jest.fn()}));
const row = {ID:'db/id', approvalStatus:'Pending Approval', canReviewApproval:true};

test.each([
    ['miner', 'Approve', 'approve'], ['miner', 'Disapprove', 'reject'],
    ['purchase', 'Approve', 'approve'], ['purchase', 'Disapprove', 'reject'],
])('%s submits its database ID and decision', async (moduleKey, label, decision) => {
    const prompt = jest.spyOn(window, 'prompt').mockReturnValue('Correct the weight');
    const status = decision === 'approve' ? 'Approved' : 'Not Approved';
    api.patch.mockResolvedValue({data:{workflow:{status}, notification:{sent:true}}});
    const update = jest.fn();
    render(<SubmissionDecision moduleKey={moduleKey} row={row} onDecision={update} />);
    fireEvent.click(screen.getByRole('button',{name:label}));
    await waitFor(() => expect(update).toHaveBeenCalledWith(row.ID,status));
    expect(api.patch).toHaveBeenCalledWith(`approval-workflow/3ts/${moduleKey}/db%2Fid/decision`,
        {decision,reason:decision === 'approve' ? '' : 'Correct the weight'});
    prompt.mockRestore();
});

test('a read-only row has no decision buttons', () => {
    render(<SubmissionDecision moduleKey="miner" row={{...row,canReviewApproval:false}} />);
    expect(screen.queryByRole('button')).toBeNull();
});

beforeEach(() => localStorage.setItem('_authUsr', JSON.stringify({email: 'info@minexx.co', roles: ['supervisor']})));

test('users without the supervisor role see no decision cell content', () => {
 localStorage.setItem('_authUsr', JSON.stringify({email: 'trace.agent@example.com'}));
 const {container} = render(<SubmissionDecision moduleKey="miner" row={{ID: 'M1', approvalStatus: 'Approved'}} onDecision={() => {}} />);
 expect(container).toBeEmptyDOMElement();
});

test('shows progress on the clicked button while the decision is saving', async () => {
    let finish;
    api.patch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<SubmissionDecision moduleKey="miner" row={row} onDecision={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', {name: 'Approve'}));
    expect(await screen.findByText('Approving…')).toBeTruthy();
    screen.getAllByRole('button').forEach((button) => expect(button.disabled).toBe(true));
    finish({data: {workflow: {status: 'Approved'}, notification: {sent: true}}});
    await waitFor(() => expect(screen.queryByText('Approving…')).toBeNull());
});

test('the email address alone does not grant the supervisor role', () => {
 localStorage.setItem('_authUsr', JSON.stringify({email: 'info@minexx.co'}));
 const {container} = render(<SubmissionDecision moduleKey="miner" row={{ID: 'M1', approvalStatus: 'Pending Approval', canReviewApproval: true}} onDecision={() => {}} />);
 expect(container).toBeEmptyDOMElement();
});

test('a company supervisor sees Edit on records they may correct', () => {
 localStorage.setItem('_authUsr', JSON.stringify({email: 'site.lead@example.org'}));
 render(<SubmissionDecision moduleKey="production" row={{ID: 'P1', approvalStatus: 'Approved', canEditRecord: true}} onDecision={() => {}} />);
 expect(screen.getByRole('button', {name: /edit/i})).toBeInTheDocument();
 expect(screen.queryByRole('button', {name: 'Approve'})).toBeNull();
});
