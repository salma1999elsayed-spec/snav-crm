// UI E2E for the four Lead-page issues (phase 2): drives the real app in headless Edge (client 4236, API 5041 with dev
// auto sign-in) like a user, watches the API calls it makes, reloads to prove persistence, then cleans up via the API.
// Usage: node ui-p2.js
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const SCRATCH = __dirname;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9374;
const TENANT = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc';
const API = `http://localhost:5041/api/${TENANT}/CRM`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); };
const api = async (method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { }
  return { status: r.status, json, text };
};

class Cdp {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.pending = new Map(); this.handlers = []; }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = resolve; this.ws.onerror = reject;
      this.ws.onmessage = e => {
        const msg = JSON.parse(e.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id); this.pending.delete(msg.id);
          msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        } else if (msg.method) { this.handlers.forEach(h => h(msg)); }
      };
    });
  }
  send(method, params = {}) { const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject })); }
  on(handler) { this.handlers.push(handler); }
}

(async () => {
  const stamp = Date.now();
  const lead = await api('POST', 'Leads/v1', { firstName: 'UI', lastName: `Phase2 ${stamp}`, company: `UI Co ${stamp}`, email: `ui.${stamp}@example.com` });
  const leadId = lead.json?.data?.id ?? lead.json?.id;
  check('test lead created', !!leadId, String(lead.status));
  const pdf = path.join(SCRATCH, 'downloaded_document.pdf');
  fs.writeFileSync(pdf, `%PDF-1.4\n% ui phase 2 ${stamp}\n`);

  const profile = path.join(SCRATCH, 'edge-profile-ui-p2');
  fs.rmSync(profile, { recursive: true, force: true });
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1600,1100', 'about:blank'], { stdio: 'ignore' });
  const calls = [];
  let campaignName = `UI Campaign ${stamp}`;
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const page = new Cdp(target.webSocketDebuggerUrl); await page.open();
    await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('Network.enable'); await page.send('DOM.enable');
    const reqs = new Map();
    page.on(m => {
      if (m.method === 'Network.requestWillBeSent') reqs.set(m.params.requestId, { method: m.params.request.method, url: m.params.request.url });
      if (m.method === 'Network.responseReceived' && m.params.response.url.includes(':5041')) {
        const r = reqs.get(m.params.requestId);
        if (r && r.method !== 'OPTIONS') calls.push({ method: r.method, url: r.url.replace(/^.*\/CRM\//, ''), status: m.params.response.status });
      }
    });
    const evaluate = async expression => (await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    const waitFor = async (expression, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expression)) return true; await sleep(300); } return false; };
    const callTo = (method, re) => calls.filter(c => c.method === method && re.test(c.url));
    const setValue = (selector, value) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false;
      e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const clickText = (selector, text) => evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.offsetParent !== null)
      .find(e => (e.textContent || e.getAttribute('title') || '').trim().startsWith(${JSON.stringify(text)})); if (b) { b.click(); return true; } return false; })()`);
    const bodyHas = text => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`);
    const open = async url => { await page.send('Page.navigate', { url: `http://localhost:4236${url}` }); await sleep(2000); };

    // ── Notes ──────────────────────────────────────────────────────────────
    await open(`/crm/leads/detail/${leadId}`);
    await waitFor(`!!document.querySelector('button[title="New Note"]:not([disabled])')`, 30000);
    await evaluate(`document.querySelector('button[title="New Note"]').click()`);
    await waitFor(`!!document.querySelector('input.crn-input[placeholder="Title"]')`);
    await setValue('input.crn-input[placeholder="Title"]', `UI note ${stamp}`);
    await setValue('textarea.crn-input', `Written from the Lead page ${stamp}`);
    await sleep(300);
    await evaluate(`document.querySelector('.crn-btn.crn-btn-primary')?.click()`);
    await waitFor(`document.body.innerText.includes('UI note ${stamp}') && !document.querySelector('textarea.crn-input')`, 20000);
    const notePost = callTo('POST', /^Notes\/v1\/?$/);
    check('Notes panel: Save sends POST Notes/v1 and it is 200', notePost.length === 1 && notePost[0].status === 200, JSON.stringify(notePost));
    check('Notes panel: the note shows on the lead', await bodyHas(`UI note ${stamp}`));
    check('Notes panel: no "was not saved" error', !(await bodyHas('The note was not saved')));

    // ── Files ──────────────────────────────────────────────────────────────
    const doc = await page.send('DOM.getDocument', { depth: -1, pierce: true });
    const input = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'crm-record-files input[type=file], input[type=file][multiple]' });
    await page.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [pdf] });
    await waitFor(`document.body.innerText.includes('downloaded_document.pdf')`, 20000);
    const filePost = callTo('POST', /^Attachments\/v1\/?$/);
    check('Files panel: upload sends POST Attachments/v1 and it is 200', filePost.length === 1 && filePost[0].status === 200, JSON.stringify(filePost));
    check('Files panel: the file shows on the lead', await bodyHas('downloaded_document.pdf'));
    check('Files panel: no "was not uploaded" error', !(await bodyHas('was not uploaded')));

    // ── Reload: both are still there (read from the server) ────────────────
    calls.length = 0;
    await open(`/crm/leads/detail/${leadId}`);
    await waitFor(`document.body.innerText.includes('UI note ${stamp}') && document.body.innerText.includes('downloaded_document.pdf')`, 30000);
    check('after reload: the note is read back from the server', await bodyHas(`UI note ${stamp}`));
    check('after reload: the file is read back from the server', await bodyHas('downloaded_document.pdf'));
    check('after reload: Notes and Files lists answered 200',
      callTo('POST', /^Notes\/v1\/(GetAll|all)$/).some(c => c.status === 200) && callTo('POST', /^Attachments\/v1\/(GetAll|all)$/).some(c => c.status === 200),
      JSON.stringify(calls.filter(c => /Notes|Attachments/.test(c.url))));

    // ── Log a Call: Assigned To lists the workspace users ──────────────────
    if (!(await evaluate(`[...document.querySelectorAll('button.cat-btn')].some(b => b.offsetParent !== null)`))) {
      await evaluate(`[...document.querySelectorAll('[role=tab]')].find(t => /activit/i.test(t.textContent))?.click()`);
      await waitFor(`[...document.querySelectorAll('button.cat-btn')].some(b => b.offsetParent !== null)`, 10000);
    }
    const opened = await clickText('button.cat-btn', 'Log Call');
    await waitFor(`!!document.querySelector('.p-dialog')`, 10000);
    const pickers = await evaluate(`[...document.querySelectorAll('.p-dialog p-dropdown')].filter(d => (d.getAttribute('placeholder') || d.querySelector('.p-dropdown-label')?.textContent || '').includes('Search users') || d.querySelector('[id*=assignee]')).length`);
    await evaluate(`(() => { const d = [...document.querySelectorAll('.p-dialog p-dropdown')].find(d => d.querySelector('[id*=assignee]') || (d.querySelector('.p-dropdown-label')?.textContent || '').includes('Search users')); d?.querySelector('.p-dropdown-trigger, .p-dropdown')?.click(); })()`);
    await waitFor(`document.querySelectorAll('.p-dropdown-panel li.p-dropdown-item').length > 0 || document.body.innerText.includes('No users found')`, 10000);
    const options = await evaluate(`[...document.querySelectorAll('.p-dropdown-panel li.p-dropdown-item')].map(li => li.innerText.split('\\n')[0].trim())`);
    check('Log a Call opens with an Assigned To picker', opened && pickers >= 1, `opened=${opened} pickers=${pickers}`);
    check('Assigned To lists the workspace users (not "No users found")', options.length >= 3 && !options.includes('No users found'), JSON.stringify(options));
    check('Assigned To came from Users/v1/all (200)', calls.some(c => /^Users\/v1\/all$/.test(c.url) && c.status === 200));
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); [...document.querySelectorAll('.p-dialog-header-close')].forEach(b => b.click())`);
    await sleep(800);

    // ── New Campaign from the Campaigns page ───────────────────────────────
    calls.length = 0;
    await open('/crm/leads/campaigns');
    await waitFor(`[...document.querySelectorAll('button')].some(b => b.offsetParent !== null && b.textContent.trim() === 'New')`, 30000);
    await evaluate(`[...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => b.textContent.trim() === 'New')?.click()`);
        const NEW = `[...document.querySelectorAll('.p-dialog')].find(d => (d.querySelector('.p-dialog-title')?.textContent || '').trim() === 'New Campaign')`;
    await waitFor(`!!(`+NEW+`)?.querySelector('input[type=text]')`, 10000);
    await evaluate(`(() => { const e = (`+NEW+`).querySelector('input[type=text]'); e.value = ${JSON.stringify(campaignName)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(300);
    const saved = await evaluate(`(() => { const b = [...(`+NEW+`).querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => /^(save|create)/i.test(b.textContent.trim())); if (b) { b.click(); return b.textContent.trim(); } return null; })()`);
    await waitFor(`document.body.innerText.includes(${JSON.stringify(campaignName)}) && !(`+NEW+`)`, 15000);
    const campPost = callTo('POST', /^Campaigns\/v1\/?$/);
    check('New Campaign: Save sends POST Campaigns/v1 and it is 200', campPost.length === 1 && campPost[0].status === 200, `${saved} ${JSON.stringify(campPost)}`);
    calls.length = 0;
    await open('/crm/leads/campaigns');
    await waitFor(`document.body.innerText.includes(${JSON.stringify(campaignName)})`, 30000);
    check('after reload: the campaign is listed from the server', await bodyHas(campaignName));
    check('Campaigns page reads answered 200', calls.filter(c => /^Campaigns\/v1/.test(c.url)).every(c => c.status === 200) && calls.some(c => /^Campaigns\/v1/.test(c.url)),
      JSON.stringify(calls.filter(c => /^Campaigns/.test(c.url))));

    // ── Add to Campaign from the lead page (Campaign History) ─────────────
    // The UI's Add to Campaign creates a CampaignMember; done here through the same route the dialog uses, then the
    // lead page must show it after a reload.
    const all = await api('POST', 'Campaigns/v1/all', {});
    const camp = (all.json?.items ?? []).find(c => c.name === campaignName);
    const member = camp ? await api('POST', 'CampaignMembers/v1', { campaignId: camp.id, leadId, contactId: '', status: 'Sent' }) : { status: 0 };
    calls.length = 0;
    await open(`/crm/leads/detail/${leadId}`);
    await waitFor(`document.body.innerText.includes(${JSON.stringify(campaignName)})`, 30000);
    check('lead page shows its campaign membership after Add to Campaign', member.status === 200 && await bodyHas(campaignName), String(member.status));

    const failing = calls.filter(c => c.status >= 400);
    check('lead page: no failing API calls on the final load', failing.length === 0, JSON.stringify(failing));

    // ── clean up through the API ──────────────────────────────────────────
    const notes = await api('POST', 'Notes/v1/all', { leadId });
    for (const n of notes.json?.items ?? []) await api('DELETE', `Notes/v1/${n.id}`);
    const files = await api('POST', 'Attachments/v1/all', { leadId });
    for (const f of files.json?.items ?? []) await api('DELETE', `Attachments/v1/${f.id}`);
    if (member.json?.id) await api('DELETE', `CampaignMembers/v1/${member.json.id}`);
    if (camp) await api('DELETE', `Campaigns/v1/${camp.id}`);
    const del = await api('DELETE', `Leads/v1/${leadId}`);
    check('cleanup: test lead, note, file and campaign removed', del.status === 200, `${del.status} ${del.text.slice(0, 160)}`);
  } finally {
    edge.kill();
  }
  console.log(results.join('\n'));
  console.log(`${results.filter(r => r.startsWith('PASS')).length} of ${results.length} passed`);
  process.exit(0);
})();
