import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import ExportReview, {ReviewActions, useExportReview} from './ExportReview';
import api from '../../services/ApprovalApi';
jest.mock('../../services/ApprovalApi',()=>({get:jest.fn(),patch:jest.fn()}));
const items=[{key:'data',label:'Export data',status:'Approved'},{key:'telex',label:'Telex',status:'Not Uploaded'},
 {key:'picture',label:'Picture',status:'Pending Approval',version:'one'}];
function DocumentRows() {
 const controls = useExportReview('A/B');
 return controls.review?.items.filter(item => item.key !== 'data').map(item =>
   <ReviewActions key={item.key} item={item} {...controls} />
 ) || null;
}
test('only an uploaded pending attachment offers decisions and requires a reason',async()=>{
 const data={items,history:[],overall:'Pending Approval',canReview:true};
 api.get.mockResolvedValue({data});
 api.patch.mockResolvedValue({data:{...data,overall:'Disapproved'}});
 render(<DocumentRows/>);
 await screen.findByRole('button',{name:'Approve'});
 expect(screen.getAllByRole('button',{name:'Approve'})).toHaveLength(1);
 fireEvent.click(screen.getByText('Disapprove'));
 expect(screen.getByText('Confirm disapproval').disabled).toBe(true);
 fireEvent.change(screen.getByRole('textbox'),{target:{value:'Replace the scan'}});
 fireEvent.click(screen.getByText('Confirm disapproval'));
 await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('export-review/3ts/A%2FB',{item:'picture',version:'one',decision:'reject',reason:'Replace the scan'}));

});
test('read-only users see statuses without actions',async()=>{
 api.get.mockResolvedValue({data:{items,history:[],overall:'Pending Approval',canReview:false}});
 render(<ExportReview reference="id"/>);
 await screen.findByText('Approved');expect(screen.queryByText(/Approval history/)).toBeNull();expect(screen.queryByRole('button',{name:'Approve'})).toBeNull();
});
test('disapproved export shows a red thumbs-down with its translated label', async () => {
 api.get.mockResolvedValue({data:{items:[{key:'data',status:'Disapproved'}],canReview:true}});
 render(<ExportReview reference="rejected" t={status => status === 'Disapproved' ? 'Désapprouvé' : status}/>);
 const badge = await screen.findByText('Désapprouvé');
 expect(badge.classList.contains('btn-danger')).toBe(true);
 expect(badge.querySelector('.fa-thumbs-down')).toBeTruthy();
 expect(screen.queryByRole('button')).toBeNull();
});

beforeEach(() => localStorage.setItem('_authUsr', JSON.stringify({email: 'info@minexx.co', roles: ['supervisor']})));

test('users without the supervisor role see no review column content', async () => {
 localStorage.setItem('_authUsr', JSON.stringify({email: 'trace.agent@example.com'}));
 api.get.mockResolvedValue({data:{items:[{key:'data',label:'Export data',status:'Approved'}],canReview:false}});
 const {container} = render(<ExportReview reference="approved"/>);
 await waitFor(() => expect(api.get).toHaveBeenCalled());
 expect(container).toBeEmptyDOMElement();
});
