// Full UI audit: every page, every tab, and each page's New/Add/Create dialog opened (never saved). Records failing
// API calls (>= 400 / network errors), with the page and the step that caused them. Headless Edge, client on 4236,
// API on 5041 with dev auto sign-in. Usage: node audit-all.js <label>
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const SCRATCH = __dirname;
const LABEL = process.argv[2] || 'all';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9373;
// AUDIT_IDS=<file>: the records whose pages to open (default audit-ids.json: opp, acc, con, lead, case).
const IDS = JSON.parse(fs.readFileSync(process.env.AUDIT_IDS || path.join(SCRATCH, 'audit-ids.json'), 'utf8'));
const PAGES = [
  '/crm/dashboard', '/crm/command-center', '/crm/leads/home', '/crm/conversations', '/crm/inbox',
  '/crm/leads', '/crm/leads/add', `/crm/leads/detail/${IDS.lead}`,
  '/crm/contacts', `/crm/leads/contact-detail/${IDS.con}`,
  '/crm/accounts', `/crm/leads/account-detail/${IDS.acc}`, '/crm/leads/your-account',
  '/crm/opportunities', `/crm/leads/opportunity-detail/${IDS.opp}`,
  '/crm/price-books', '/crm/price', '/crm/leads/products', '/crm/leads/products/categories', '/crm/product-leads',
  '/crm/quotes', '/crm/orders', '/crm/invoices', '/crm/leads/contracts',
  '/crm/leads/calendar', '/crm/leads/analytics', '/crm/leads/campaigns',
  '/crm/leads/service', ...(IDS.case ? [`/crm/leads/service/cases/${IDS.case}`] : []), '/crm/leads/knowledge', '/crm/leads/queues',
  '/crm/activities', '/crm/activities/add', '/crm/meetings', '/crm/meetings/add', '/crm/meeting-room',
  '/crm/users', '/crm/users/add', '/crm/departments', '/crm/departments/add',
  '/crm/settings', '/crm/settings/audit-log', '/crm/settings/channels', '/crm/settings/custom-fields', '/crm/settings/workflows',
];
// AUDIT_PAGES=a,b: only the pages whose path contains one of these.
if (process.env.AUDIT_PAGES) { const only = process.env.AUDIT_PAGES.split(','); PAGES.splice(0, PAGES.length, ...PAGES.filter(p => only.some(o => p.includes(o)))); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
  // Every command times out (20 s): a page stuck on a native dialog or a long script must not hang the crawl.
  send(method, params = {}) {
    const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timed out`)); }, 20000);
      this.pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    });
  }
  on(handler) { this.handlers.push(handler); }
}

const norm = u => u.replace(/^https?:\/\/localhost:5041/, '').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{id}').replace(/\?.*$/, '');

(async () => {
  const profile = path.join(SCRATCH, `edge-profile-auditall-${LABEL}-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1600,1100', 'about:blank'], { stdio: 'ignore' });
  const report = {};
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const page = new Cdp(target.webSocketDebuggerUrl); await page.open();
    await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('Network.enable');
    let current = null, step = 'load';
    const requests = new Map();
    page.on(m => {
      // A native alert/confirm/prompt blocks the page: dismiss it, and note it (a screen should use its own dialogs).
      if (m.method === 'Page.javascriptDialogOpening') {
        page.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
        if (current) current.console.push(`native ${m.params.type}: ${String(m.params.message).slice(0, 120)} [${step}]`);
        return;
      }
      if (!current) return;
      if (m.method === 'Network.requestWillBeSent') requests.set(m.params.requestId, { url: m.params.request.url, method: m.params.request.method });
      if (m.method === 'Network.responseReceived') {
        const r = requests.get(m.params.requestId);
        const url = m.params.response.url;
        if (m.params.response.status >= 400 && url.includes(':5041') && r?.method !== 'OPTIONS') {
          current.failed.push({ status: m.params.response.status, method: r?.method ?? '', url: norm(url), step });
        }
      }
      if (m.method === 'Network.loadingFailed' && !m.params.canceled) {
        const r = requests.get(m.params.requestId);
        if (r?.url.includes(':5041') && r.method !== 'OPTIONS') current.failed.push({ status: 'ERR', method: r.method, url: norm(r.url), step });
      }
      if (m.method === 'Runtime.exceptionThrown') current.console.push(`exception: ${(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 200)}`);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') current.console.push(`error: ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200)}`);
    });
    const evaluate = async expression => (await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    const visible = `e => e.offsetParent !== null`;
    const banners = `[...document.querySelectorAll('.p-toast-message-error, .p-toast-message-warn, .p-message-error, .p-message-warn, .p-inline-message-error, [role=alert], .alert-danger')]
      .filter(e => e.offsetParent !== null || e.closest('.p-toast')).map(e => e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 160)).filter(Boolean)`;

    for (const url of PAGES) {
      current = { failed: [], console: [], banners: [], buttons: [] };
      try {
      requests.clear(); step = 'load';
      await page.send('Page.navigate', { url: `http://localhost:4236${url}` });
      await sleep(url === PAGES[0] ? 20000 : 7000);
      const tabs = await evaluate(`[...document.querySelectorAll('[role=tab]')].filter(${visible}).length`);
      for (let i = 0; i < Math.min(tabs, 14); i++) {
        step = 'tab ' + (await evaluate(`([...document.querySelectorAll('[role=tab]')].filter(${visible})[${i}]?.textContent || '').trim().slice(0, 30)`));
        await evaluate(`[...document.querySelectorAll('[role=tab]')].filter(${visible})[${i}]?.click()`);
        await sleep(1300);
      }
      // the page's create buttons (opened, never saved)
      const buttonsJs = `[...document.querySelectorAll('button, a.p-button, p-button button')].filter(${visible}).filter(b => /^\\s*(\\+\\s*)?(new|add|create)\\b/i.test(b.textContent || b.getAttribute('aria-label') || ''))`;
      const labels = await evaluate(`${buttonsJs}.map(b => (b.textContent || b.getAttribute('aria-label')).trim().slice(0, 40))`);
      current.buttons = [...new Set(labels)];
      for (const label of current.buttons.slice(0, 6)) {
        step = 'button ' + label;
        const before = await evaluate('location.pathname');
        await evaluate(`${buttonsJs}.find(b => (b.textContent || b.getAttribute('aria-label')).trim().startsWith(${JSON.stringify(label)}))?.click()`);
        await sleep(3500);
        current.banners.push(...(await evaluate(banners)).map(b => `[${step}] ${b}`));
        // close a dialog / go back
        await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); [...document.querySelectorAll('.p-dialog-header-close, .p-sidebar-close')].forEach(b => b.click())`);
        await sleep(800);
        if ((await evaluate('location.pathname')) !== before) { await page.send('Page.navigate', { url: `http://localhost:4236${url}` }); await sleep(6000); }
      }
      step = 'end';
      current.banners.push(...(await evaluate(banners)));
      current.banners = [...new Set(current.banners)];
      } catch (err) {
        current.console.push(`crawl error at ${step}: ${err.message}`);
      }
      report[url] = current;
      // Written after every page: a crawl cut short still leaves its findings.
      fs.writeFileSync(path.join(SCRATCH, `audit-all-${LABEL}.json`), JSON.stringify(report, null, 2));
      process.stdout.write('.');
    }
  } finally {
    edge.kill();
  }
  fs.writeFileSync(path.join(SCRATCH, `audit-all-${LABEL}.json`), JSON.stringify(report, null, 2));
  console.log('\nwritten');
  process.exit(0);
})();
