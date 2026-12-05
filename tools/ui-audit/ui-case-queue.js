// UI E2E for Case <-> Queue: a queue that takes cases (API), then in headless Edge: New Case with that queue picked,
// the case page showing it, Edit -> Queue None -> Save, the list's Queue column; the API calls and the database
// after each step. Cleans up through the API. Usage: node ui-case-queue.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9377;
const TENANT = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc';
const API = `http://localhost:5041/api/${TENANT}/CRM`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`);
const api = async (method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { }
  return { status: r.status, json, text };
};
const sql = q => execFileSync('sqlcmd', ['-S', '(localdb)\\mssqllocaldb', '-d', 'MyCrmDev', '-I', '-h', '-1', '-W', '-Q', `SET NOCOUNT ON; ${q}`]).toString().trim();

(async () => {
  const stamp = String(Date.now()).slice(-8);
  const queueName = `UI Case Queue ${stamp}`;
  const queue = await api('POST', 'Queues/v1', { name: queueName, description: 'ui', isActive: true, supportedObjects: ['case'] });
  const queueId = queue.json?.id;
  check('test queue that takes cases created (API)', !!queueId, `${queue.status}`);
  const subject = `UI queue case ${stamp}`;
  let caseId = null;

  const profile = path.join(__dirname, `edge-profile-ui-case-queue-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1600,1100', 'about:blank'], { stdio: 'ignore' });
  const calls = [];
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl); let id = 0; const pending = new Map(); const reqs = new Map();
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
      if (m.method === 'Network.requestWillBeSent') reqs.set(m.params.requestId, { method: m.params.request.method, url: m.params.request.url, body: m.params.request.postData });
      if (m.method === 'Network.responseReceived' && m.params.response.url.includes(':5041')) {
        const r = reqs.get(m.params.requestId);
        if (r && r.method !== 'OPTIONS') calls.push({ method: r.method, url: r.url.replace(/^.*\/CRM\//, ''), status: m.params.response.status, body: r.body });
      }
    };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
    const waitFor = async (expression, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expression)) return true; await sleep(300); } return false; };
    const clickButton = text => evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled)
      .find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (b) { b.click(); return true; } return false; })()`);
    // Opens the PrimeNG dropdown whose input has this id and picks the option with this label.
    const pick = async (inputId, label) => {
      await evaluate(`document.getElementById(${JSON.stringify(inputId)})?.closest('.p-dropdown')?.click()`);
      await waitFor(`[...document.querySelectorAll('.p-dropdown-item')].some(li => li.textContent.trim() === ${JSON.stringify(label)})`, 10000);
      return evaluate(`(() => { const li = [...document.querySelectorAll('.p-dropdown-item')].find(li => li.textContent.trim() === ${JSON.stringify(label)}); if (li) { li.click(); return true; } return false; })()`);
    };
    const failing = () => calls.filter(c => c.status >= 400).map(c => `${c.status} ${c.method} ${c.url}`);

    // 1. New Case with the queue picked
    await send('Page.navigate', { url: 'http://localhost:4236/crm/leads/service' });
    await waitFor(`[...document.querySelectorAll('button')].some(b => b.offsetParent !== null && b.textContent.trim() === 'New')`, 30000);
    await sleep(1000);
    await clickButton('New');
    await waitFor(`!!document.getElementById('nc-queue')`, 10000);
    const picked = await pick('nc-queue', queueName);
    check('New Case offers the queue that takes cases, and it can be picked', picked);
    check('New Case does not offer a leads-only queue', !(await evaluate(`[...document.querySelectorAll('.p-dropdown-item')].some(li => li.textContent.trim() === 'Sales Lead Queue')`)));
    await evaluate(`(() => { const i = [...document.querySelectorAll('.p-dialog input.sf-form__input')].find(i => i.offsetParent !== null);
      i.value = ${JSON.stringify(subject)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    calls.length = 0;
    await clickButton('Save');
    await waitFor(`[...document.querySelectorAll('.p-toast-message')].some(t => /Case created/.test(t.textContent))`, 20000);
    await sleep(1500);
    const post = calls.find(c => c.method === 'POST' && /^Cases\/v1\/?$/.test(c.url));
    check('Save: POST Cases/v1 is 200 and sends the queue', post?.status === 200 && (post.body || '').includes(queueId), `${post?.status} ${(post?.body || '').slice(0, 200)}`);
    check('Save: no failing API calls', failing().length === 0, JSON.stringify(failing()));
    caseId = sql(`SELECT TOP 1 CAST(Id AS varchar(36)) FROM CRM.[Case] WHERE Subject='${subject}'`).toLowerCase();
    const stored = sql(`SELECT ISNULL(CAST(QueueId AS varchar(36)),'none') FROM CRM.[Case] WHERE Id='${caseId}'`).toLowerCase();
    check('MyCrmDev: the case is in the queue', stored === queueId.toLowerCase(), stored);
    check('the list shows the case with its queue (Queue column)', await waitFor(`[...document.querySelectorAll('tr')].some(tr => tr.textContent.includes(${JSON.stringify(subject)}) && tr.textContent.includes(${JSON.stringify(queueName)}))`, 15000));

    // 2. The case page shows the queue; Edit -> None -> Save takes it out
    await send('Page.navigate', { url: `http://localhost:4236/crm/leads/service/cases/${caseId}` });
    const shows = await waitFor(`document.querySelector('[data-testid=case-queue]')?.textContent.trim() === ${JSON.stringify(queueName)}`, 30000);
    check('the case page shows its queue', shows, await evaluate(`document.querySelector('[data-testid=case-queue]')?.textContent.trim()`));
    await clickButton('Edit');
    await waitFor(`!!document.getElementById('cd-queue')`, 10000);
    await pick('cd-queue', 'None');
    calls.length = 0;
    await clickButton('Save');
    await waitFor(`document.querySelector('[data-testid=case-queue]')?.textContent.trim() === '—'`, 20000);
    const put = calls.find(c => c.method === 'PUT' && /^Cases\/v1\/?$/.test(c.url));
    check('Edit -> Queue None -> Save: PUT Cases/v1 is 200 with queueId ""', put?.status === 200 && /"queueId":""/.test(put.body || ''), `${put?.status} ${(put?.body || '').slice(0, 200)}`);
    check('Edit: no failing API calls', failing().length === 0, JSON.stringify(failing()));
    const cleared = sql(`SELECT ISNULL(CAST(QueueId AS varchar(36)),'none') FROM CRM.[Case] WHERE Id='${caseId}'`);
    check('MyCrmDev: the case is in no queue', cleared === 'none', cleared);

    // 3. Reload: the page still shows no queue; Edit back into the queue persists across a reload
    await clickButton('Edit');
    await waitFor(`!!document.getElementById('cd-queue')`, 10000);
    await pick('cd-queue', queueName);
    await clickButton('Save');
    await waitFor(`document.querySelector('[data-testid=case-queue]')?.textContent.trim() === ${JSON.stringify(queueName)}`, 20000);
    await send('Page.navigate', { url: `http://localhost:4236/crm/leads/service/cases/${caseId}` });
    check('after reload: the case page shows the queue it was moved back to',
      await waitFor(`document.querySelector('[data-testid=case-queue]')?.textContent.trim() === ${JSON.stringify(queueName)}`, 30000));
  } finally { edge.kill(); }

  // Clean up through the API: the case, then its queue.
  if (caseId) check('test case deleted', (await api('DELETE', `Cases/v1/${caseId}`)).status === 200);
  if (queueId) check('test queue deleted', (await api('DELETE', `Queues/v1/${queueId}`)).status === 200);
  console.log(results.join('\n'));
  console.log(`${results.filter(r => r.startsWith('PASS')).length} of ${results.length} passed`);
  process.exit(0);
})();
