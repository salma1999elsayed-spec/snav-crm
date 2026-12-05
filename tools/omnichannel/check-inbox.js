// End-to-end checks of the omnichannel inbox API on the seeded E-Commerce conversations (run seed-ecommerce.js
// first, with the API from start-api.ps1 and mock-providers.js running). It works as the auto-signed-in dev user
// (manager), as the inbox page does, and prints one line per check; exit code 1 when any fails.
// It changes the seeded conversations (replies, an assignment, links, a case, a contact, a lead, a close/reopen):
// run seed-ecommerce.js --fresh for untouched ones.
// Usage: node check-inbox.js [--api http://localhost:5041] [--tenant <id>]
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const API = opt('--api', 'http://localhost:5041');
const TENANT = opt('--tenant', '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc');
const CONV = `${API}/api/${TENANT}/CRM/Conversations/v1`;
const OUTBOX = path.join(__dirname, 'outbox.jsonl');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, '.state.json'), 'utf8'));
let failures = 0;

function check(name, ok, detail = '') {
  if (!ok) { failures++; }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function call(method, url, body, headers = {}) {
  const res = await fetch(url, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

const list = async (query = '') => (await call('GET', `${CONV}?pageSize=100&${query}`)).json;
const outboxLines = () => (fs.existsSync(OUTBOX) ? fs.readFileSync(OUTBOX, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);

(async () => {
  const all = await list('status=Open,Pending,Closed');
  const byName = name => all.items.find(c => (c.customerDisplayName ?? '').includes(name) || c.customerHandle === name);
  const ofType = type => all.items.filter(c => c.channelType === type);

  // ---- list, filters, search ----
  check('list: 16+ conversations across 4 channels', all.totalCount >= 16
    && ['WhatsApp', 'Facebook', 'Instagram', 'Email'].every(t => ofType(t).length >= 4), `total ${all.totalCount}`);
  for (const type of ['WhatsApp', 'Facebook', 'Instagram', 'Email']) {
    const page = await list(`channelType=${type}`);
    check(`filter channelType=${type}`, page.items.length >= 4 && page.items.every(c => c.channelType === type), `${page.items.length}`);
  }
  const search = await list('search=NT-10533');
  check('search by message text (order number)', search.items.length >= 1 && search.items.every(c => c.channelType === 'Instagram'), `${search.items.length}`);
  const searchName = await list('search=Layla');
  check('search by customer name', searchName.items.some(c => c.customerDisplayName === 'Layla Mansour'));
  const bad = await call('GET', `${CONV}?channelType=Fax`);
  check('unknown channel filter is a 400', bad.status === 400);

  // ---- auto-link ----
  const saraWa = all.items.find(c => c.channelType === 'WhatsApp' && c.customerDisplayName === 'Sara Khalil');
  const saraMail = all.items.find(c => c.channelType === 'Email' && c.customerHandle === 'sara.khalil@example.com');
  check('WhatsApp auto-linked to the contact by phone', saraWa?.contactId === state.records.contactId);
  check('E-mail auto-linked to the contact by address', saraMail?.contactId === state.records.contactId);
  check('E-mail thread keeps its subject', saraMail?.subject === 'Exchange size for order NT-10482', saraMail?.subject);

  // ---- e-mail threading ----
  const acme = all.items.find(c => c.channelType === 'Email' && c.customerHandle === 'procurement@acme-events.example');
  const acmeThread = (await call('GET', `${CONV}/${acme.id}`)).json;
  check('E-mail follow-up threads into the same conversation', acmeThread.messages.filter(m => m.direction === 'Inbound').length >= 2);

  // ---- replies on every channel (mock outbox) ----
  const before = outboxLines().length;
  for (const c of [saraWa, ofType('Facebook')[0], ofType('Instagram')[0], saraMail]) {
    const reply = await call('POST', `${CONV}/${c.id}/replies`, { text: `Thanks for your message! (${c.channelType} check ${Date.now()})` });
    check(`reply on ${c.channelType} is Sent`, reply.status === 201 && reply.json.deliveryStatus === 'Sent',
      `${reply.status} ${reply.json?.deliveryStatus ?? ''} ${reply.json?.errorMessage ?? ''}`.trim());
  }
  const sent = outboxLines().slice(before);
  check('the four replies reached the providers (mock outbox)', sent.length >= 4, sent.map(s => s.channel).join(', '));
  const mail = sent.find(s => s.channel === 'Email');
  check('e-mail reply is "Re: <subject>" to the customer', mail?.subject === 'Re: Exchange size for order NT-10482' && mail?.to === 'sara.khalil@example.com',
    mail ? `${mail.subject} → ${mail.to}` : 'none');

  const failed = await call('POST', `${CONV}/${ofType('Facebook')[1].id}/replies`, { text: 'This one should bounce #fail' });
  check('a refused reply shows as Failed with the reason', failed.json?.deliveryStatus === 'Failed' && /Mock refusal/.test(failed.json?.errorMessage ?? ''),
    failed.json?.errorMessage);
  const replied = (await call('GET', `${CONV}/${saraWa.id}`)).json.conversation;
  check('first reply sets FirstResponseAt and clears unread', !!replied.firstResponseAt && replied.unreadCount === 0);

  // ---- SLA: the sweep runs every minute, so wait (up to 75 s) for every overdue, unanswered one to be marked ----
  const overdueIds = all.items.filter(c => !c.firstResponseAt && c.firstResponseDueAt && Date.parse(c.firstResponseDueAt) < Date.now()).map(c => c.id);
  let breachedIds = [];
  for (let waited = 0; waited <= 75; waited += 5) {
    breachedIds = (await list('slaBreached=true&status=Open,Pending,Closed')).items.map(c => c.id);
    if (overdueIds.every(id => breachedIds.includes(id))) { break; }
    await new Promise(r => setTimeout(r, 5000));
  }
  check('SLA: every overdue, unanswered conversation is marked breached', overdueIds.length > 0 && overdueIds.every(id => breachedIds.includes(id)),
    `${breachedIds.length} breached, ${overdueIds.length} were overdue`);

  // ---- assignment and status ----
  const layla = byName('Layla');
  const me = (await call('GET', `${API}/api/auth/me`)).json;
  const meId = me?.userId ?? me?.id;
  const assigned = await call('POST', `${CONV}/${layla.id}/assign`, { ownerId: meId });
  check('assign to me', assigned.status === 200 && assigned.json.ownerId?.toLowerCase() === String(meId).toLowerCase(), `${assigned.status}`);
  const mine = await list(`ownerId=${meId}`);
  check('filter: mine', mine.items.some(c => c.id === layla.id));
  const unassigned = await list('unassigned=true');
  check('filter: unassigned excludes it', !unassigned.items.some(c => c.id === layla.id));
  const pending = await call('POST', `${CONV}/${layla.id}/pending`);
  check('mark pending', pending.json?.status === 'Pending');
  const closed = await call('POST', `${CONV}/${layla.id}/close`);
  check('close', closed.json?.status === 'Closed');
  const closedReply = await call('POST', `${CONV}/${layla.id}/replies`, { text: 'hello' });
  check('reply to a closed conversation is a 409', closedReply.status === 409);
  const reopened = await call('POST', `${CONV}/${layla.id}/reopen`);
  check('reopen', reopened.json?.status === 'Open');

  // ---- links and conversions ----
  const order = await call('PUT', `${CONV}/${saraWa.id}/link`, { recordType: 'Order', recordId: state.records.orderId });
  check('link the order', order.status === 200 && order.json.orderId === state.records.orderId, `${order.status}`);
  const caseMade = await call('POST', `${CONV}/${layla.id}/create-case`, { priority: 'High' });
  check('create case from a complaint', caseMade.status === 201 && !!caseMade.json.caseId, `${caseMade.status} ${JSON.stringify(caseMade.json?.errors ?? caseMade.json?.detail ?? '')}`);
  if (caseMade.json?.caseId) {
    const kase = (await call('GET', `${API}/api/${TENANT}/CRM/Cases/v1/${caseMade.json.caseId}`)).json;
    const c = kase?.data ?? kase;
    check('the case: origin = channel, description = the customer\'s message, priority High',
      c?.origin === 'WhatsApp' && /Layla Mansour wrote/.test(c?.description ?? '') && c?.priority === 'High', `${c?.origin} / ${c?.priority}`);
  }
  const caseAgain = await call('POST', `${CONV}/${layla.id}/create-case`, {});
  check('a second case is a 409 CaseAlreadyLinked', caseAgain.status === 409 && caseAgain.json?.title === 'CaseAlreadyLinked');

  const noAccount = await call('POST', `${CONV}/${byName('Omar').id}/create-contact`, {});
  check('create contact without an account is a 400 on accountId', noAccount.status === 400 && !!noAccount.json?.errors?.accountId);
  const contact = await call('POST', `${CONV}/${byName('Omar').id}/create-contact`, { accountId: state.records.accountId });
  check('create contact (phone from WhatsApp, account linked too)', contact.status === 201 && !!contact.json.contactId
    && contact.json.accountId === state.records.accountId, `${contact.status} ${JSON.stringify(contact.json?.errors ?? '')}`);

  const karim = byName('Karim');
  // A lead made for this customer by an earlier run is auto-linked by phone when the conversation starts: that is fine.
  const lead = karim.leadId
    ? { status: 201, json: karim }
    : await call('POST', `${CONV}/${karim.id}/create-lead`, { company: 'Karim Events' });
  check(`create lead from a high-intent buyer${karim.leadId ? ' (already auto-linked to the lead of an earlier run)' : ''}`,
    lead.status === 201 && !!lead.json.leadId, `${lead.status} ${lead.json?.detail ?? ''}`);
  if (lead.json?.leadId) {
    const l = (await call('GET', `${API}/api/${TENANT}/CRM/Leads/v1/${lead.json.leadId}`)).json;
    check('the lead\'s source channel is WhatsApp', (l?.data ?? l)?.sourceChannel === 'WhatsApp', (l?.data ?? l)?.sourceChannel);
  }
  const fbLead = await call('POST', `${CONV}/${ofType('Facebook').find(c => !c.leadId).id}/create-lead`, {});
  check('create lead from Facebook (placeholders for unknown name)', fbLead.status === 201 || fbLead.status === 409, `${fbLead.status}`);

  const unlink = await call('DELETE', `${CONV}/${saraWa.id}/link/Order`);
  check('unlink the order', unlink.status === 200 && unlink.json.orderId === null);

  // ---- webhook security ----
  const raw = JSON.stringify({ object: 'page', entry: [] });
  const forged = await call('POST', `${API}/api/webhooks/facebook`, JSON.parse(raw), { 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) });
  check('a delivery with a wrong signature is refused (401)', forged.status === 401);
  const verify = await fetch(`${API}/api/webhooks/facebook?hub.mode=subscribe&hub.verify_token=local-dev-verify-token&hub.challenge=abc123`);
  check('Meta callback verification echoes the challenge', verify.status === 200 && (await verify.text()) === 'abc123');
  const verifyBad = await fetch(`${API}/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123`);
  check('a wrong verify token is refused (403)', verifyBad.status === 403);
  const ts = Math.floor(Date.now() / 1000).toString();
  const mailForged = await fetch(`${API}/api/webhooks/email/${state.email.endpointId}`, {
    method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'X-Webhook-Timestamp': ts,
      'X-Webhook-Signature': 'v1=' + crypto.createHmac('sha256', 'not-the-secret').update(`${ts}.{}`).digest('hex') },
  });
  check('an e-mail delivery with a wrong signature is refused (401)', mailForged.status === 401);

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch(error => { console.error(`\nERROR: ${error.stack}`); process.exit(1); });
