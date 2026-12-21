import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import EmailConfiguration from './EmailConfiguration';
import api from '../../services/ApprovalApi';

jest.mock('../../services/ApprovalApi', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn() }));
const survey = { key: 'custom_demo', label: 'Field Survey', table: 'Field Surveys', idColumn: 'ID', companyColumn: 'Company' };
const production = { key: 'production', label: 'Production', table: 'Production', idColumn: 'ID' };
const purchase = { key: 'purchase', label: 'Purchase Tracker', table: 'Purchase Tracker', idColumn: 'ID' };

beforeEach(() => { jest.clearAllMocks(); localStorage.setItem('_authUsr', JSON.stringify({ type: 'minexx' })); });

test('switching companies changes module choices, with no Add module button', async () => {
  localStorage.setItem('_dash', '3ts');
  api.get.mockImplementation(async path => ({ data: path.endsWith('/catalog') ? {
    platform: '3ts', configurations: [], registered: [production, purchase],
    companies: [{ id: '4tk53shf', name: 'COMICVDE', modules: [production] }, { id: 'ce62et6r', name: 'BASEMIN', modules: [purchase] }],
    tables: [],
  } : {} }));
  render(<EmailConfiguration country="DRC" />);
  await screen.findByText('2 companies in DRC');
  expect(api.get).toHaveBeenCalledWith('email-configurations/catalog', { params: { country: 'DRC', dashboard: '3ts' } });
  const modules = screen.getByLabelText('Module', {selector: '#notification-module'});
  expect(within(modules).queryByText('Purchase Tracker')).toBeNull();
  fireEvent.change(screen.getByLabelText('Company'), {target:{value:'ce62et6r'}});
  expect(within(modules).getByText('Purchase Tracker')).toBeTruthy();
  expect(within(modules).queryByText('Production')).toBeNull();
  expect(screen.queryByRole('button', {name:'Add module'})).toBeNull();
  expect(screen.getByText('Recipients · BASEMIN · Purchase Tracker')).toBeTruthy();
});

test('an administrator can add several Supervisors and Trace Agents for a mining company', async () => {
  const miner = {key:'miner',label:'Miner',table:'Miners',idColumn:'ID'};
  api.get.mockImplementation(async path => ({data:path.endsWith('/catalog') ? {
    platform:'3ts',configurations:[],registered:[production,miner],tables:[],
    companies:[{id:'4tk53shf',name:'COMICVDE',modules:[production,miner]}],
  } : {}}));
  api.put.mockImplementation(async (_, config) => ({data:{configuration:{...config,module:'miner',companyId:'4tk53shf',platform:'3ts'}}}));
  render(<EmailConfiguration country="DRC" />);
  await screen.findByText('1 company in DRC');
  fireEvent.change(screen.getByLabelText('Module', {selector:'#notification-module'}), {target:{value:'miner'}});
  const addTo = (selector, label, email) => {
    const field = screen.getByLabelText(label, {selector});
    fireEvent.change(field, {target:{value:email}});
    fireEvent.keyDown(field, {key:'Enter'});
  };
  addTo('#supervisor-email', 'Supervisor Emails', 'supervisor@example.org');
  addTo('#supervisor-email', 'Supervisor Emails', 'Second.Supervisor@example.org');
  addTo('#trace-agent-email', 'Responsible Trace Agent Emails', 'agent@example.org');
  addTo('#trace-agent-email', 'Responsible Trace Agent Emails', 'agent2@example.org');
  fireEvent.click(screen.getByRole('button', {name:'Remove agent2@example.org'}));
  fireEvent.click(screen.getByRole('button', {name:'Save configuration'}));
  await screen.findByText('Configuration active');
  expect(api.put).toHaveBeenCalledWith('email-configurations/company/miner/3ts/4tk53shf', expect.objectContaining({
    supervisors:[expect.objectContaining({email:'supervisor@example.org'}), expect.objectContaining({email:'second.supervisor@example.org'})],
    traceAgents:[expect.objectContaining({email:'agent@example.org'})],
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

test('the page is in French when French is the selected language', async () => {
  localStorage.setItem('_lang', 'fr');
  api.get.mockImplementation(async path => ({data: path.endsWith('/catalog') ? {
    platform:'3ts', configurations:[], registered:[production], tables:[],
    companies:[{id:'4tk53shf', name:'COMICVDE', modules:[production]}],
  } : {}}));
  try {
    render(<EmailConfiguration country="DRC" />);
    expect(await screen.findByText('1 entreprise en DRC')).toBeTruthy();
    expect(screen.getByRole('heading', {name:'Configuration des e-mails'})).toBeTruthy();
    expect(screen.getByLabelText('E-mails des superviseurs')).toBeTruthy();
    expect(screen.getByLabelText('E-mails des agents de traçabilité responsables')).toBeTruthy();
    expect(screen.getByRole('button', {name:'Enregistrer la configuration'})).toBeTruthy();
    expect(screen.getByRole('tab', {name:'Journal des envois'})).toBeTruthy();
    expect(screen.queryByText('Save configuration')).toBeNull();
  } finally { localStorage.removeItem('_lang'); }
});

test('a loading skeleton shows until the configurations arrive', async () => {
  let finish;
  api.get.mockImplementation(path => (path.endsWith('/catalog') ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve({data:{}})));
  const { container } = render(<EmailConfiguration country="DRC" />);
  expect(screen.getByText('Loading configurations…')).toBeTruthy();
  expect(container.querySelectorAll('.ec-bone').length).toBeGreaterThan(10);
  finish({data:{platform:'3ts', configurations:[], registered:[production], tables:[], companies:[{id:'4tk53shf', name:'COMICVDE', modules:[production]}]}});
  await screen.findByText('1 company in DRC');
  expect(screen.queryByText('Loading configurations…')).toBeNull();
});
