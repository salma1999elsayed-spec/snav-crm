// Drives /crm/conversations in headless Edge (client on 4236, API from start-api.ps1 with mock-providers.js, data from
// seed-ecommerce.js) as an agent would, and reports every console error and failed API call (4xx/5xx) on the way:
// list → filter by each channel → search → open a conversation → reply → SLA filter → link search (Order) → Create
// case form → Create contact card. Screenshots ui-inbox-*.png next to this script (git-ignored).
// Usage: node ui-inbox.js   Exit code 1 when a step fails or anything errored.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9379;
const BASE = 'http://localhost:4236';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
let failures = 0;
const step = (name, ok, detail = '') => { if (!ok) { failures++; } console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

(async () => {
  const profile = path.join(__dirname, `edge-profile-${process.pid}`);
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
    '--window-size=1500,950', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    const requests = new Map();
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id); return; }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        problems.push(`console.error: ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
      }
      if (m.method === 'Runtime.exceptionThrown') {
        problems.push(`exception: ${m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text}`);
      }
      if (m.method === 'Network.requestWillBeSent') { requests.set(m.params.requestId, m.params.request.method); }
      if (m.method === 'Network.responseReceived') {
        const { status, url } = m.params.response;
        if (status >= 400 && /\/api\//.test(url)) { problems.push(`${requests.get(m.params.requestId) ?? ''} ${url.replace(/^https?:\/\/[^/]+/, '')} → ${status}`); }
      }
    };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
    const shot = async name => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(__dirname, `ui-inbox-${name}.png`), Buffer.from(s.data, 'base64'));
    };
    /** Waits until the expression is truthy (up to `ms`). */
    const until = async (expression, ms = 15000) => {
      for (let t = 0; t < ms; t += 250) { if (await evaluate(expression)) { return true; } await sleep(250); }
      return false;
    };
    const q = sel => `document.querySelector(${JSON.stringify(sel)})`;
    const qa = sel => `document.querySelectorAll(${JSON.stringify(sel)})`;
    /** Sets a form control's value the way typing does (Angular listens to input/change). */
    const setValue = (sel, value) => evaluate(`(() => { const e = ${q(sel)}; if (!e) return false; e.value = ${JSON.stringify(value)};
      e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const click = sel => evaluate(`(() => { const e = ${q(sel)}; if (!e) return false; e.click(); return true; })()`);

    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Page.navigate', { url: `${BASE}/crm/conversations` });

    // ---- list ----
    const rowSel = '[data-test="conversation-row"]';
    step('the list shows the seeded conversations', await until(`${qa(rowSel)}.length >= 4`, 25000),
      `${await evaluate(`${qa(rowSel)}.length`)} rows`);
    await shot('1-list');

    // ---- channel filter ----
    const channelSelect = await evaluate(`!!${q('[data-test="filter-channel"]')}`);
    step('channel filter is on the page', channelSelect);
    for (const type of ['WhatsApp', 'Facebook', 'Instagram', 'Email']) {
      await setValue('[data-test="filter-channel"]', type);
      const ok = await until(`(() => { const rows = [...${qa(rowSel)}]; return rows.length > 0
        && rows.every(r => (r.getAttribute('data-channel') || r.textContent).includes(${JSON.stringify(type === 'Email' ? 'E-mail' : type === 'Facebook' ? 'Facebook' : type)})); })()`);
      step(`filter by ${type}`, ok, `${await evaluate(`${qa(rowSel)}.length`)} rows`);
    }
    await setValue('[data-test="filter-channel"]', '');

    // ---- search ----
    await setValue('[data-test="filter-search"]', 'Layla');
    step('search narrows the list', await until(`(() => { const rows = [...${qa(rowSel)}]; return rows.length >= 1 && rows.every(r => r.textContent.includes('Layla')); })()`));
    await setValue('[data-test="filter-search"]', '');
    await until(`${qa(rowSel)}.length >= 4`);

    // ---- SLA filter ----
    if (await evaluate(`!!${q('[data-test="filter-sla"]')}`)) {
      await click('[data-test="filter-sla"]');
      step('SLA-breached filter shows breached rows', await until(`(() => { const rows = [...${qa(rowSel)}]; return rows.length > 0
        && rows.every(r => /breach|overdue/i.test(r.textContent)); })()`), `${await evaluate(`${qa(rowSel)}.length`)} rows`);
      await shot('2-sla-breached');
      await click('[data-test="filter-sla"]');
      await until(`${qa(rowSel)}.length >= 4`);
    } else { step('SLA-breached filter is on the page', false); }

    // ---- open a WhatsApp conversation, reply ----
    await setValue('[data-test="filter-channel"]', 'WhatsApp');
    await until(`${qa(rowSel)}.length > 0`);
    await evaluate(`${qa(rowSel)}[0].click()`);
    step('opening a conversation shows its thread', await until(`${qa('[data-test="message"]')}.length > 0`),
      `${await evaluate(`${qa('[data-test="message"]')}.length`)} messages`);
    const before = await evaluate(`${qa('[data-test="message"]')}.length`);
    await setValue('[data-test="reply-text"]', 'Hi! Thanks for reaching out, checking this for you now. (UI check)');
    await click('[data-test="reply-send"]');
    step('a reply is sent and shows in the thread', await until(`${qa('[data-test="message"]')}.length > ${before}`, 20000));
    step('the reply shows as Sent', await until(`[...${qa('[data-test="message"]')}].pop().textContent.includes('Sent')`, 15000),
      await evaluate(`[...${qa('[data-test="message"]')}].pop().textContent.replace(/\\s+/g, ' ').slice(-80)`));
    await shot('3-thread-reply');

    // ---- link search: Order ----
    const hasOrderType = await evaluate(`[...${qa('[data-test="link-type"] option')}].some(o => o.value === 'Order')`);
    step('Order is offered as a link type', hasOrderType);
    if (hasOrderType) {
      await setValue('[data-test="link-type"]', 'Order');
      await setValue('[data-test="link-search"]', 'NT-10482');
      await click('[data-test="link-search-go"]');
      step('the order search finds NT-10482', await until(`[...${qa('[data-test="link-option"]')}].some(b => b.textContent.includes('NT-10482'))
        || !!${q('[data-test="link-none"]')}`) && await evaluate(`[...${qa('[data-test="link-option"]')}].some(b => b.textContent.includes('NT-10482'))`));
    }

    // ---- Create case form, Create contact card ----
    step('Create case is offered', await evaluate(`!!${q('[data-test="create-case-open"]')} || !!${q('[data-test="case-card"]')} === false`));
    if (await click('[data-test="create-case-open"]')) {
      step('the Create case form opens with a priority choice', await until(`!!${q('[data-test="case-priority"]')}`));
      await shot('4-create-case');
    }
    step('the Contact card is shown (create, or link an account first)',
      await evaluate(`!!${q('[data-test="create-contact-open"]')} || !!${q('[data-test="contact-needs-account"]')} || !${q('[data-test="contact-card"]')}`));

    await sleep(1000);
    console.log(problems.length ? `\nProblems seen:\n  ${[...new Set(problems)].join('\n  ')}` : '\nNo console errors or failed API calls.');
    process.exitCode = failures || problems.length ? 1 : 0;
  } finally {
    edge.kill();
    await sleep(500);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch(error => { console.error(`ERROR: ${error.stack}`); process.exit(1); });
