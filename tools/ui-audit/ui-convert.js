// UI E2E for Convert Lead: a fresh lead (API), its page in headless Edge, Convert as a user does it, the API calls it
// makes, then the database. Usage: node ui-convert.js [--peek]
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9376;
const TENANT = '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc';
const API = `http://localhost:5041/api/${TENANT}/CRM`;
const PEEK = process.argv.includes('--peek');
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
  const lead = await api('POST', 'Leads/v1', {
    firstName: 'Salma', lastName: `Convert ${stamp}`, company: `Convert Co ${stamp}`, email: `convert.${stamp}@example.com`,
    phone: `04${stamp}`, amount: 25000, expectedCloseDate: new Date(Date.now() + 30 * 864e5).toISOString(),
  });
  const leadId = lead.json?.data?.id ?? lead.json?.id;
  check('test lead created (Salma / Convert ...)', !!leadId, `${lead.status} ${lead.text.slice(0, 120)}`);

  const profile = path.join(__dirname, `edge-profile-ui-convert-${process.pid}`);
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
    const dialogs = () => evaluate(`[...document.querySelectorAll('.p-dialog')].map(d => ({ title: d.querySelector('.p-dialog-title')?.textContent?.trim(),
      labels: [...d.querySelectorAll('label')].map(l => l.textContent.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 40),
      buttons: [...d.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()).filter(Boolean),
      empty: [...d.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio])')].filter(i => i.offsetParent !== null && !i.value).map(i => i.getAttribute('placeholder') || i.id || i.name || '?') }))`);
    const clickIn = (title, text) => evaluate(`(() => { const d = [...document.querySelectorAll('.p-dialog')].find(d => (d.querySelector('.p-dialog-title')?.textContent || '').trim() === ${JSON.stringify(title)});
      const b = d && [...d.querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (b) { b.click(); return true; } return false; })()`);

    await send('Page.navigate', { url: `http://localhost:4236/crm/leads/detail/${leadId}` });
    await waitFor(`[...document.querySelectorAll('button')].some(b => b.offsetParent !== null && b.textContent.trim() === 'Convert')`, 30000);
    await sleep(1500);
    await evaluate(`[...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => b.textContent.trim() === 'Convert').click()`);
    await sleep(2500);
    let shown = await dialogs();
    if (PEEK) console.log('after Convert:', JSON.stringify(shown, null, 1));

    // A "Required Fields" step first: the lead's fields the conversion needs (filled from the lead where it has them).
    if (shown.some(d => d.title === 'Required Fields')) {
      await evaluate(`(() => { const d = [...document.querySelectorAll('.p-dialog')].find(d => d.querySelector('.p-dialog-title')?.textContent?.trim() === 'Required Fields');
        [...d.querySelectorAll('input')].filter(i => i.offsetParent !== null && !i.value && i.type !== 'checkbox').forEach(i => { i.value = i.type === 'number' ? '25000' : 'Web'; i.dispatchEvent(new Event('input', { bubbles: true })); }); })()`);
      await clickIn('Required Fields', 'Save & Convert');
      await sleep(3000);
      shown = await dialogs();
      if (PEEK) console.log('after Required Fields:', JSON.stringify(shown, null, 1));
    }

    const convert = shown.find(d => /convert/i.test(d.title || '') && d.title !== 'Required Fields');
    check('the Convert Lead dialog opens', !!convert, JSON.stringify(shown.map(d => d.title)));
    if (PEEK) { console.log(results.join('\n')); return; }
    if (convert) {
      const button = convert.buttons.find(b => /^convert$/i.test(b)) ?? convert.buttons.find(b => /convert/i.test(b));
      const ready = await waitFor(`[...document.querySelectorAll('.p-dialog')].some(d => d.querySelector('.p-dialog-title')?.textContent?.trim() === 'Convert Lead' && [...d.querySelectorAll('button')].some(b => b.textContent.trim() === 'Convert' && !b.disabled))`, 20000);
      check('the Convert button becomes enabled once the dialog has the lead details', ready);
      calls.length = 0;
      await clickIn(convert.title, button);
      await sleep(700);
      console.log('validation:', JSON.stringify(await evaluate(`(() => { const c = window.ng?.getComponent(document.querySelector('app-lead-detail')); return c ? { error: c.getConvertValidationError(), company: c.leadData?.company, last: c.leadData?.lastName, phone: c.leadData?.phone, email: c.leadData?.email, opp: c.newOpportunityName, amount: c.convertAmount, close: String(c.convertCloseDate), owner: c.leadOwnerId, dupes: c.duplicateAccounts?.length, confirm: c.confirmNewAccount } : 'no ng'; })()`)));
      console.log('right after click:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.p-toast-message')].map(e => e.textContent.replace(/\\s+/g, ' ').trim())`)), JSON.stringify(await evaluate(`(() => { const d = [...document.querySelectorAll('.p-dialog')].find(d => /Convert Lead/.test(d.textContent)); return d ? [...d.querySelectorAll('.p-dropdown-label')].map(l => l.textContent.trim()) : null; })()`)));
      // Wait for the conversion itself (the page shows "Converted" as a path stage, so the text alone proves nothing);
      // leaving the page earlier aborts it in flight (499) and the server rolls it back.
      for (let i = 0; i < 200 && !calls.some(c => c.method === 'POST' && /^Leads\/v1\/ConvLeadToOpport$/.test(c.url)); i++) await sleep(300);
      await sleep(2500);
      console.log('toasts:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.p-toast-message, .text-danger, .field-error-msg')].filter(e => e.offsetParent !== null || e.closest('.p-toast')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 12)`)));
      console.log('clicked:', button, JSON.stringify(calls.map(c => c.status + ' ' + c.method + ' ' + c.url)));
      const step = (method, re) => calls.filter(c => c.method === method && re.test(c.url));
      const contactPost = step('POST', /^Contacts\/v1\/?$/);
      check('Convert: POST Accounts/v1 is 200', step('POST', /^Accounts\/v1\/?$/).some(c => c.status === 200), JSON.stringify(step('POST', /^Accounts\/v1\/?$/).map(c => c.status)));
      check('Convert: POST Contacts/v1 is 200 and sends firstName + lastName', contactPost.some(c => c.status === 200)
        && contactPost.some(c => /"firstName":"Salma"/.test(c.body || '') && new RegExp(`"lastName":"Convert ${stamp}"`).test(c.body || '')),
        JSON.stringify(contactPost.map(c => ({ status: c.status, body: (c.body || '').slice(0, 160) }))));
      check('Convert: POST Opportunitys/v1 is 200', step('POST', /^Opportunitys\/v1\/?$/).some(c => c.status === 200), JSON.stringify(step('POST', /^Opportunitys\/v1\/?$/).map(c => c.status)));
      check('Convert: POST Leads/v1/ConvLeadToOpport is 200', step('POST', /^Leads\/v1\/ConvLeadToOpport$/).some(c => c.status === 200));
      const failing = calls.filter(c => c.status >= 400);
      check('Convert: no failing API calls', failing.length === 0, JSON.stringify(failing.map(c => `${c.status} ${c.method} ${c.url}`)));
      check('no "Conversion failed" message on the page', !(await evaluate(`document.body.innerText.includes('Conversion failed')`)));
    }

    // The database: the lead converted, its contact named and on its account, the deal on the account.
    const row = sql(`SELECT CAST(IsConverted AS int), ISNULL(CAST(AccountId AS varchar(36)),''), ISNULL(CAST(ConvertedOpportunityId AS varchar(36)),'') FROM CRM.Lead WHERE Id='${leadId}'`).split(/\s+/);
    check('MyCrmDev: the lead is converted, with its account and opportunity', row[0] === '1' && !!row[1] && !!row[2], row.join(' '));
    const contact = sql(`SELECT TOP 1 ISNULL(FirstName,'<null>') + '|' + ISNULL(LastName,'<null>') + '|' + ISNULL(CAST(AccountId AS varchar(36)),'') FROM CRM.Contact WHERE Email='convert.${stamp}@example.com'`);
    const [first, last, contactAccount] = contact.split('|');
    check('MyCrmDev: the contact is Salma / Convert ... on the account', first === 'Salma' && last === `Convert ${stamp}` && contactAccount?.toLowerCase() === row[1]?.toLowerCase(), contact);
    const opp = row[2] ? sql(`SELECT ISNULL(CAST(AccountId AS varchar(36)),'') FROM CRM.Opportunity WHERE Id='${row[2]}'`) : '';
    check('MyCrmDev: the opportunity is on the account', !!opp && opp.toLowerCase() === row[1]?.toLowerCase(), opp);
    const roleRow = row[2] ? sql(`SELECT COUNT(*) FROM CRM.OpportunityContactRole r JOIN CRM.Contact c ON c.Id = r.ContactId WHERE r.OpportunityId='${row[2]}' AND c.Email='convert.${stamp}@example.com' AND r.IsPrimary=1`) : '0';
    check('MyCrmDev: the contact is the deal primary contact role', roleRow === '1', roleRow);

    // Reload: the page shows the lead as converted, naming the account.
    await send('Page.navigate', { url: `http://localhost:4236/crm/leads/detail/${leadId}` });
    await waitFor(`document.body.innerText.includes('Convert Co ${stamp}')`, 30000);
    check('after reload: the lead page shows it converted', await evaluate(`!![...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.trim() === 'Convert') === false || /This lead (was|has been) converted|Converted Lead|Lead Converted/i.test(document.body.innerText)`));
    fs.writeFileSync(path.join(__dirname, 'ui-convert-ids.json'), JSON.stringify({ leadId, accountId: row[1], opportunityId: row[2] }));
  } finally { edge.kill(); }
  console.log(results.join('\n'));
  console.log(`${results.filter(r => r.startsWith('PASS')).length} of ${results.length} passed`);
  process.exit(0);
})();
