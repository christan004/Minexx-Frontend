import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import EmailConfiguration from './EmailConfiguration';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn() }));
const survey = { key: 'custom_demo', label: 'Field Survey', table: 'Field Surveys', idColumn: 'ID', companyColumn: 'Company' };
const production = { key: 'production', label: 'Production', table: 'Production', idColumn: 'ID' };
const purchase = { key: 'purchase', label: 'Purchase Tracker', table: 'Purchase Tracker', idColumn: 'ID' };

beforeEach(() => { jest.clearAllMocks(); localStorage.setItem('_authUsr', JSON.stringify({ type: 'minexx' })); });

test('switching companies changes module choices and adding a table opens its recipient form', async () => {
  localStorage.setItem('_dash', '3ts');
  api.get.mockImplementation(async path => ({ data: path.endsWith('/catalog') ? {
    platform: '3ts', configurations: [], registered: [production, purchase],
    companies: [{ id: '4tk53shf', name: 'COMICVDE', modules: [production] }, { id: 'ce62et6r', name: 'BASEMIN', modules: [purchase] }],
    tables: [{ table: survey.table, keyColumns: ['ID'], companyColumns: ['Company'] }],
  } : {} }));
  api.post.mockResolvedValue({ data: { module: survey } });
  render(<EmailConfiguration country="DRC" />);
  await screen.findByText('2 companies in DRC');
  expect(screen.queryByText('Workspace')).toBeNull();
  expect(api.get).toHaveBeenCalledWith('email-configurations/catalog', { params: { country: 'DRC', dashboard: '3ts' } });
  const modules = screen.getByLabelText('Module', {selector: '#notification-module'});
  expect(within(modules).queryByText('Purchase Tracker')).toBeNull();
  fireEvent.change(screen.getByLabelText('Company'), {target:{value:'ce62et6r'}});
  expect(within(modules).getByText('Purchase Tracker')).toBeTruthy();
  expect(within(modules).queryByText('Production')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Add module'}));
  fireEvent.change(screen.getByLabelText('Module', {selector: '#add-company-module'}), {target:{value:''}});
  fireEvent.change(screen.getByLabelText('Module name'), {target:{value:survey.label}});
  fireEvent.change(screen.getByLabelText('Source table'), {target:{value:survey.table}});
  fireEvent.click(screen.getByRole('button',{name:'Save module'}));
  await screen.findByText('Recipients · BASEMIN · Field Survey');
  expect(api.post).toHaveBeenCalledWith('email-configurations/catalog/modules', {
    country:'DRC', dashboard:'3ts', companyId:'ce62et6r', label:survey.label, table:survey.table, idColumn:'ID', companyColumn:'Company',
  });
});

test('an administrator can configure the Miner supervisor and Trace Agent for a mining company', async () => {
  const miner = {key:'miner',label:'Miner',table:'Miners',idColumn:'ID'};
  api.get.mockImplementation(async path => ({data:path.endsWith('/catalog') ? {
    platform:'3ts',configurations:[],registered:[production,miner],tables:[],
    companies:[{id:'4tk53shf',name:'COMICVDE',modules:[production,miner]}],
  } : {}}));
  api.put.mockImplementation(async (_, config) => ({data:{configuration:{...config,module:'miner',companyId:'4tk53shf',platform:'3ts'}}}));
  render(<EmailConfiguration country="DRC" />);
  await screen.findByText('1 company in DRC');
  fireEvent.change(screen.getByLabelText('Module', {selector:'#notification-module'}), {target:{value:'miner'}});
  fireEvent.change(screen.getByLabelText('Supervisor Email', {selector:'#supervisor-email'}), {target:{value:'supervisor@example.org'}});
  fireEvent.change(screen.getByLabelText('Responsible Trace Agent Email', {selector:'#trace-agent-email'}), {target:{value:'agent@example.org'}});
  fireEvent.click(screen.getByRole('button', {name:'Save configuration'}));
  await screen.findByText('Configuration active');
  expect(api.put).toHaveBeenCalledWith('email-configurations/company/miner/3ts/4tk53shf', expect.objectContaining({
    supervisor:expect.objectContaining({email:'supervisor@example.org'}),
    traceAgent:expect.objectContaining({email:'agent@example.org'}),
  }));
});

test('the delivery log shows ten deliveries per page and moves between pages', async () => {
  const deliveries = Array.from({length: 23}, (_, index) => ({id:`d${index + 1}`, status:'sent', module:'production', companyName:'COMICVDE', eventId:`event-${index + 1}`}));
  api.get.mockImplementation(async path => ({data: path.endsWith('/catalog') ? {
    platform:'3ts', configurations:[], registered:[production], tables:[],
    companies:[{id:'4tk53shf', name:'COMICVDE', modules:[production]}],
  } : path.endsWith('/deliveries') ? {deliveries} : {}}));
  render(<EmailConfiguration country="DRC" />);
  fireEvent.click(await screen.findByRole('tab', {name:'Delivery log'}));
  expect(await screen.findByText('Showing 1–10 of 23')).toBeTruthy();
  expect(screen.getByText('event-10')).toBeTruthy();
  expect(screen.queryByText('event-11')).toBeNull();
  fireEvent.click(screen.getByText('3'));
  expect(screen.getByText('Showing 21–23 of 23')).toBeTruthy();
  expect(screen.getByText('event-23')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Rows per page'), {target:{value:'25'}});
  expect(screen.getByText('Showing 1–23 of 23')).toBeTruthy();
});
