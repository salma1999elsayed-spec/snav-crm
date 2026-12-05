// Screenshots of pages in headless Edge (client 4236, API 5041 with dev auto sign-in), for a visual check of the
// theme. Writes <name>.png next to this script (git-ignored with the other outputs). Also reports, per page, the
// computed colours of a few landmarks, so the brand tokens can be checked without looking.
// Usage: node ui-screens.js [path ...]   (default: a set of key pages)
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9378;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pages = process.argv.slice(2).length ? process.argv.slice(2) : [
  '/crm/dashboard', '/crm/command-center', '/crm/conversations', '/crm/leads', '/crm/opportunities', '/crm/leads/service',
  '/crm/settings', '/crm/price-books',
];

(async () => {
  const profile = path.join(__dirname, `edge-profile-screens-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl); let id = 0; const pending = new Map();
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable'); await send('Runtime.enable');
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
    for (const p of pages) {
      await send('Page.navigate', { url: `http://localhost:4236${p}` });
      await sleep(7000);
      const colours = await evaluate(`(() => {
        const cs = s => { const e = document.querySelector(s); return e ? getComputedStyle(e) : null; };
        const root = getComputedStyle(document.documentElement);
        const btn = cs('.p-button:not(.p-button-outlined):not(.p-button-text)');
        return { primaryToken: root.getPropertyValue('--brand-primary').trim(), body: getComputedStyle(document.body).backgroundColor,
          sidebar: cs('.sf-sidebar')?.backgroundColor, activeNav: cs('.sf-nav-item.active')?.borderLeftColor,
          button: btn?.backgroundColor, text: getComputedStyle(document.body).color };
      })()`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const name = p.replace(/^\//, '').replace(/[\/]/g, '_') || 'root';
      fs.writeFileSync(path.join(__dirname, `${name}.png`), Buffer.from(shot.data, 'base64'));
      console.log(p, JSON.stringify(colours));
    }
  } finally { edge.kill(); }
  process.exit(0);
})();
