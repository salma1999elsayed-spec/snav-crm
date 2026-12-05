// Opens a page in headless Edge, optionally clicks a button by its text, and prints the visible buttons and dialogs.
// Usage: node ui-peek.js <path> [button text]
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9375;
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [url, button] = process.argv.slice(2);
  const profile = path.join(__dirname, `edge-profile-peek-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1600,1100', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
    const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl); let id = 0; const pending = new Map();
    await new Promise(r => { ws.onopen = r; });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
    await send('Page.navigate', { url: `http://localhost:4236${url}` });
    await sleep(12000);
    const buttons = `[...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => (b.textContent || b.getAttribute('title') || '').trim().slice(0, 40)).filter(Boolean)`;
    console.log('buttons:', JSON.stringify(await evaluate(buttons)));
    if (button) {
      console.log('clicked:', await evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).find(b => (b.textContent || '').trim().includes(${JSON.stringify(button)})); b?.click(); return !!b; })()`));
      await sleep(2500);
      console.log('dialogs:', JSON.stringify(await evaluate(`[...document.querySelectorAll('.p-dialog')].map(d => ({ title: d.querySelector('.p-dialog-title')?.textContent?.trim(), inputs: d.querySelectorAll('input').length, buttons: [...d.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean) }))`)));
    }
  } finally { edge.kill(); }
  process.exit(0);
})();
