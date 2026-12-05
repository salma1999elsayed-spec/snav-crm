// Local stand-ins for the outside services the CRM sends to, so replies can be tested end to end without real
// credentials:
//   - Meta Graph API (WhatsApp Cloud API, Facebook Messenger, Instagram messaging) on http://localhost:5099
//       GET  /{version}/{accountId}?fields=…   → the account (the channel health check: Connected)
//       POST /{version}/{accountId}/messages   → a message id (WhatsApp and Messenger answer shapes both included)
//       A reply whose text contains "#fail" is refused (400, Graph error 100), to see a failed delivery in the inbox.
//   - SMTP sink on localhost:2525 (no TLS, no sign-in): accepts every e-mail (Email channel health check and replies).
// Every outbound message is printed and appended to outbox.jsonl next to this script (git-ignored).
// Usage: node mock-providers.js   (Ctrl+C to stop). No npm packages.
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const GRAPH_PORT = Number(process.env.MOCK_GRAPH_PORT || 5099);
const SMTP_PORT = Number(process.env.MOCK_SMTP_PORT || 2525);
const OUTBOX = path.join(__dirname, 'outbox.jsonl');

function record(entry) {
  const line = { at: new Date().toISOString(), ...entry };
  fs.appendFileSync(OUTBOX, JSON.stringify(line) + '\n');
  console.log(`[${line.at}] ${entry.channel} → ${entry.to}: ${String(entry.text ?? '').slice(0, 120).replace(/\s+/g, ' ')}`);
}

// ---- Graph API ----
http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${GRAPH_PORT}`);
  const parts = url.pathname.split('/').filter(Boolean); // [version, accountId, edge?]
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (!/^Bearer \S+/.test(req.headers.authorization || '')) {
    return send(401, { error: { message: 'Missing access token', type: 'OAuthException', code: 190 } });
  }
  if (req.method === 'GET' && parts.length === 2) {
    return send(200, {
      id: parts[1], name: 'Nile Threads (mock)', username: 'nilethreads.mock',
      display_phone_number: '+1 555 0100', verified_name: 'Nile Threads', quality_rating: 'GREEN',
    });
  }
  if (req.method === 'POST' && parts.length === 3 && parts[2] === 'messages') {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw); } catch { return send(400, { error: { message: 'Invalid JSON', code: 100 } }); }
      const whatsapp = body.messaging_product === 'whatsapp';
      const to = whatsapp ? body.to : body.recipient?.id;
      const text = whatsapp ? body.text?.body : body.message?.text;
      if (String(text ?? '').includes('#fail')) {
        record({ channel: whatsapp ? 'WhatsApp' : `Messenger(${parts[1]})`, to, text, result: 'refused (#fail)' });
        return send(400, { error: { message: '(#100) Mock refusal: the reply contained #fail', type: 'OAuthException', code: 100 } });
      }
      const id = (whatsapp ? 'wamid.MOCK' : 'm_MOCK') + Date.now() + Math.random().toString(36).slice(2, 8);
      record({ channel: whatsapp ? 'WhatsApp' : `Messenger(${parts[1]})`, to, text, id });
      send(200, { messaging_product: 'whatsapp', contacts: [{ input: to, wa_id: to }], messages: [{ id }], recipient_id: to, message_id: id });
    });
    return;
  }
  send(404, { error: { message: `Mock Graph: no route for ${req.method} ${url.pathname}`, code: 803 } });
}).listen(GRAPH_PORT, () => console.log(`Mock Meta Graph API on http://localhost:${GRAPH_PORT}`));

// ---- SMTP sink ----
net.createServer(socket => {
  socket.setEncoding('utf8');
  let buffer = '';
  let inData = false;
  let mail = { from: '', to: [], data: '' };
  const reply = line => socket.write(line + '\r\n');
  reply('220 localhost Mock SMTP ready');
  socket.on('data', chunk => {
    buffer += chunk;
    for (;;) {
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end < 0) return;
        mail.data += buffer.slice(0, end);
        buffer = buffer.slice(end + 5);
        inData = false;
        const subject = /^Subject: (.*)$/mi.exec(mail.data)?.[1] ?? '';
        const bodyStart = mail.data.indexOf('\r\n\r\n');
        const text = bodyStart >= 0 ? mail.data.slice(bodyStart + 4) : '';
        record({ channel: 'Email', to: mail.to.join(', '), from: mail.from, subject, text });
        mail = { from: '', to: [], data: '' };
        reply('250 OK: queued');
        continue;
      }
      const nl = buffer.indexOf('\r\n');
      if (nl < 0) return;
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 2);
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === 'EHLO') { reply('250-localhost'); reply('250 SIZE 10485760'); }
      else if (verb === 'HELO') reply('250 localhost');
      else if (verb === 'MAIL') { mail.from = /<([^>]*)>/.exec(line)?.[1] ?? ''; reply('250 OK'); }
      else if (verb === 'RCPT') { mail.to.push(/<([^>]*)>/.exec(line)?.[1] ?? ''); reply('250 OK'); }
      else if (verb === 'DATA') { inData = true; reply('354 End data with <CR><LF>.<CR><LF>'); }
      else if (verb === 'RSET') { mail = { from: '', to: [], data: '' }; reply('250 OK'); }
      else if (verb === 'NOOP') reply('250 OK');
      else if (verb === 'QUIT') { reply('221 Bye'); socket.end(); return; }
      else reply('502 Command not implemented');
    }
  });
  socket.on('error', () => { });
}).listen(SMTP_PORT, () => console.log(`Mock SMTP sink on localhost:${SMTP_PORT}`));
