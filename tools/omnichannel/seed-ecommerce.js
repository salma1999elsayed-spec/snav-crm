// Seeds realistic E-Commerce conversations on all four customer channels (WhatsApp, Facebook Messenger, Instagram,
// E-mail) through the API's real webhook endpoints, signed exactly as Meta and the mail service sign them, so the
// whole path runs: signature check → routing → conversation/thread → auto-link → SLA → real-time hints → inbox.
//
// Needs: the API started with start-api.ps1 (local Meta app secret, Graph pointed at the mock), and mock-providers.js
// running (channel health checks and replies go there).
//
// What it does (idempotent; ids it creates are kept in .state.json next to this script, git-ignored):
//   1. Signs in as the dev admin (POST /api/dev/token) for the admin-only set-up.
//   2. Makes sure the store's four channels exist and are Connected (Channels/v1 + health check):
//      WhatsApp number, Facebook Page, Instagram account, support mailbox (with its inbound `email` webhook endpoint).
//   3. Makes sure there is a customer to link to: account "Nile Threads Online Customers", contact Sara Khalil (e-mail
//      and phone that the e-mail and WhatsApp threads auto-link on) and her order NT-10482.
//   4. Delivers 16 conversations, 4 per channel: a product availability / sizing question, an order status / shipping
//      inquiry, a complaint / return, and a high-intent buyer. Some are 40-90 minutes old, so they pass the 15-minute
//      first-response SLA (the minutely SLA sweep marks them breached).
// Run again: new messages are added to the same customers' threads (a closed one reopens). --fresh: new customers,
// except Sara Khalil, the known customer the CRM already has (her two threads are reused and stay linked).
// Usage: node seed-ecommerce.js [--fresh] [--api http://localhost:5041] [--tenant <id>]
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const API = opt('--api', 'http://localhost:5041');
const TENANT = opt('--tenant', '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc');
const FRESH = args.includes('--fresh');
// Must match start-api.ps1 (the local Meta app's secret; Facebook and Instagram fall back to it).
const META_APP_SECRET = process.env.META_APP_SECRET || 'local-dev-meta-app-secret';
const STATE_FILE = path.join(__dirname, '.state.json');
const RUN = Date.now().toString(36);
const CRM = `${API}/api/${TENANT}/CRM`;

const CHANNELS = {
  WhatsApp: { name: 'Nile Threads WhatsApp', externalAccountId: '100200300400', credentials: 'mock-whatsapp-token', sla: 15 },
  Facebook: { name: 'Nile Threads Messenger', externalAccountId: '200300400500', credentials: 'mock-page-token', sla: 15 },
  Instagram: { name: 'Nile Threads Instagram', externalAccountId: '300400500600', credentials: 'mock-instagram-token', sla: 15 },
  Email: {
    name: 'Nile Threads Support Mailbox', externalAccountId: 'support@nilethreads.test', sla: 60,
    credentials: JSON.stringify({ host: 'localhost', port: 2525, security: 'None', fromName: 'Nile Threads Support' }),
  },
};

const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
const saveState = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
let adminToken = '';

async function call(method, url, body, { token = adminToken, okStatuses = [] } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (!res.ok && !okStatuses.includes(res.status)) {
    throw new Error(`${method} ${url.replace(API, '')} → ${res.status} ${typeof json === 'string' ? json : JSON.stringify(json)}`);
  }
  return { status: res.status, json };
}

// ---- set-up ----

async function ensureChannels() {
  const list = (await call('GET', `${CRM}/Channels/v1`)).json;
  const accounts = Array.isArray(list) ? list : list?.items ?? [];
  const result = {};
  for (const [type, spec] of Object.entries(CHANNELS)) {
    let account = accounts.find(a => a.channelType === type && a.name === spec.name);
    if (!account) {
      account = (await call('POST', `${CRM}/Channels/v1`, {
        channelType: type, name: spec.name, externalAccountId: spec.externalAccountId, credentials: spec.credentials,
        firstResponseSlaMinutes: spec.sla,
      })).json;
      console.log(`+ channel ${type}: ${spec.name}`);
    }
    if (type === 'Email') { account = await ensureEmailWebhook(account); }
    if (account.status !== 'Connected') {
      const health = (await call('POST', `${CRM}/Channels/v1/${account.id}/health-check`)).json;
      if (health.status !== 'Connected') {
        throw new Error(`${type} channel did not connect: ${health.lastError ?? health.status}. Is mock-providers.js running, `
          + 'and was the API started with start-api.ps1?');
      }
      account = health;
    }
    result[type] = account;
  }
  return result;
}

/** The mailbox's inbound hook: a workspace `email` endpoint, whose secret is only shown once (kept in .state.json). */
async function ensureEmailWebhook(account) {
  const linked = account.webhook?.status === 'Active' && state.email?.endpointId === account.webhook.id && state.email?.secret;
  if (linked) { return account; }
  const registered = (await call('POST', `${CRM}/Webhooks/v1`, { name: `Nile Threads inbound e-mail ${RUN}`, provider: 'email' })).json;
  const endpoint = registered.endpoint ?? registered;
  const secret = registered.secret ?? endpoint.secret;
  if (!endpoint?.id || !secret) { throw new Error(`Unexpected webhook registration answer: ${JSON.stringify(registered)}`); }
  state.email = { endpointId: endpoint.id, secret };
  saveState();
  console.log(`+ email webhook endpoint ${endpoint.id}`);
  return (await call('PUT', `${CRM}/Channels/v1/${account.id}`, { webhookEndpointId: endpoint.id })).json;
}

/** Whether the record exists and the given caller ('' = the API's auto-signed-in user) can see it. */
async function exists(entity, id, token = '') {
  if (!id) { return false; }
  const { status } = await call('GET', `${CRM}/${entity}/v1/${id}`, undefined, { token, okStatuses: [400, 403, 404] });
  return status === 200;
}

/**
 * The customer records the inbox user links to. They are created as the API's auto-signed-in user (the one the inbox
 * page works as, start-api.ps1 -User), so that user owns and sees them. Records of an earlier run that this user
 * cannot see (another owner) are deleted first, so there is one Sara Khalil to auto-link to.
 */
async function ensureCustomer() {
  state.records ??= {};
  const r = state.records;
  // GET by id is not limited to the caller's team (linking is), so "usable" = the inbox user owns the account and contact.
  const me = String((await call('GET', `${API}/api/auth/me`, undefined, { token: '' })).json?.userId ?? '').toLowerCase();
  const ownedByMe = async (entity, id) => {
    if (!id) { return false; }
    const { status, json } = await call('GET', `${CRM}/${entity}/v1/${id}`, undefined, { token: '', okStatuses: [400, 403, 404] });
    const row = json?.data ?? json;
    return status === 200 && [row?.ownerId, row?.owner, row?.createdBy].some(v => String(v ?? '').toLowerCase() === me);
  };
  const visible = (await ownedByMe('Accounts', r.accountId)) && (await ownedByMe('Contacts', r.contactId)) && (await exists('Orders', r.orderId));
  if (!visible) {
    for (const [entity, key] of [['Orders', 'orderId'], ['Contacts', 'contactId'], ['Accounts', 'accountId']]) {
      if (r[key] && (await exists(entity, r[key], adminToken))) {
        await call('DELETE', `${CRM}/${entity}/v1/${r[key]}`, undefined, { okStatuses: [404] });
        console.log(`- ${entity} ${r[key]} (not visible to the inbox user)`);
      }
      delete r[key];
    }
    const asUser = { token: '' };
    r.accountId = (await call('POST', `${CRM}/Accounts/v1`, {
      name: 'Nile Threads Online Customers', description: 'B2C web-shop customers (seeded by tools/omnichannel).',
    }, asUser)).json.id;
    r.contactId = (await call('POST', `${CRM}/Contacts/v1`, {
      accountId: r.accountId, firstName: 'Sara', lastName: 'Khalil', email: 'sara.khalil@example.com', phone: '+20 100 123 4567',
      description: 'Repeat web-shop customer (seeded by tools/omnichannel).',
    }, asUser)).json.id;
    r.orderId = (await call('POST', `${CRM}/Orders/v1`, {
      orderNumber: 'NT-10482', accountId: r.accountId, status: 'Activated', orderDate: new Date(Date.now() - 6 * 86400000).toISOString(),
    }, asUser)).json.id;
    console.log('+ account Nile Threads Online Customers, contact Sara Khalil, order NT-10482');
  }
  saveState();
}

// ---- deliveries ----

const minutesAgo = m => Date.now() - m * 60000;
let seq = 0;
const nextId = prefix => `${prefix}${RUN}${(++seq).toString().padStart(3, '0')}`;
/** A customer id; --fresh gives new customers (new conversations) on every run. */
const who = id => (FRESH ? `${id.slice(0, -4)}${(Date.now() % 10000).toString().padStart(4, '0')}` : id);

const SCENARIOS = {
  WhatsApp: [
    { kind: 'order status', from: '201001234567', name: 'Sara Khalil', known: true, messages: [
      [55, 'Hi! My order NT-10482 was supposed to arrive on Monday and I still have nothing. Can you check where it is?'],
      [52, 'The tracking link hasn\'t updated since it left the warehouse.'] ] },
    { kind: 'sizing', from: '971501112233', name: 'Omar Haddad', messages: [
      [4, 'Is the Linen Overshirt available in olive, size XL? I\'m 185 cm and 90 kg, would you go XL or L?'] ] },
    { kind: 'complaint / return', from: '966551234567', name: 'Layla Mansour', messages: [
      [80, 'I received the Aria midi dress in black but I ordered navy.'],
      [79, { image: 'Photo of the label' }],
      [78, 'I need an exchange or a refund please, it was a gift for Friday.'] ] },
    { kind: 'high intent', from: '201112223344', name: 'Karim Aziz', messages: [
      [2, 'We want 40 embroidered hoodies for our team event on the 20th. What is your bulk price, and can you add our logo? Ready to pay a deposit today.'] ] },
  ],
  Facebook: [
    { kind: 'sizing', from: '7100000000000001', messages: [
      [6, 'Do the canvas kids sneakers run small? My son is EU 31 in most brands.'] ] },
    { kind: 'order status', from: '7100000000000002', messages: [
      [45, 'Hello, how long does shipping to Alexandria take? My order NT-10511 shows "processing" for 4 days.'] ] },
    { kind: 'complaint / return', from: '7100000000000003', messages: [
      [70, 'The zipper on the travel backpack broke after two days. Very disappointed.'],
      [69, { attachment: 'image' }] ] },
    { kind: 'high intent', from: '7100000000000004', messages: [
      [3, 'I\'ll buy the leather weekender bag today if you can do free shipping. Is the tan one in stock?'] ] },
  ],
  Instagram: [
    { kind: 'availability', from: '1780000000000001', messages: [
      [5, 'Is the cream cable-knit from your last reel back in stock in M?'],
      [5, { attachment: 'ig_reel' }] ] },
    { kind: 'shipping', from: '1780000000000002', messages: [
      [40, 'Tracking says delivered but nothing came. Order NT-10533. Can you help?'] ] },
    { kind: 'refund complaint', from: '1780000000000003', messages: [
      [90, 'I returned my jeans two weeks ago and still no refund. This is the third time I ask.'] ] },
    { kind: 'high intent', from: '1780000000000004', messages: [
      [1, 'Saw the new collection drop 😍 can I reserve 3 pieces before launch? I can pay now.'] ] },
  ],
  Email: [
    { kind: 'exchange', from: 'sara.khalil@example.com', name: 'Sara Khalil', known: true, subject: 'Exchange size for order NT-10482', messages: [
      [35, 'Hello,\n\nCould I exchange the linen trousers from order NT-10482 for a size 38 instead of 36?\n\nThanks,\nSara'] ] },
    { kind: 'order status', from: 'm.farouk@example.org', name: 'Mona Farouk', subject: 'Where is my order NT-10560?', messages: [
      [20, 'Hi team,\n\nI paid for order NT-10560 last week and have not received any shipping e-mail. Please advise.\n\nMona'] ] },
    { kind: 'complaint', from: 'h.nasser@example.net', name: 'Hany Nasser', subject: 'Formal complaint: damaged parcel', messages: [
      [95, 'Dear Nile Threads,\n\nMy parcel arrived torn open and one shirt is missing. I expect a replacement or a full refund.\n\nHany Nasser'] ] },
    { kind: 'high intent (B2B)', from: 'procurement@acme-events.example', name: 'Acme Events Procurement',
      subject: 'Quote request: 120 polo shirts with logo', messages: [
        [12, 'Hello,\n\nWe need 120 navy polo shirts with our logo embroidered, delivered by the end of the month. Please send a quote and lead time.\n\nRegards,\nNadia, Acme Events'],
        [8, 'Adding: sizes roughly 30 S, 50 M, 30 L, 10 XL. Budget approved, we can sign this week.'] ] },
  ],
};

function metaSignature(raw) {
  return 'sha256=' + crypto.createHmac('sha256', META_APP_SECRET).update(raw).digest('hex');
}

async function deliverMeta(product, payload) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${API}/api/webhooks/${product}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Hub-Signature-256': metaSignature(raw) }, body: raw,
  });
  const text = await res.text();
  if (!res.ok) { throw new Error(`${product} delivery → ${res.status} ${text}`); }
  const answer = JSON.parse(text);
  if (!answer.recorded) { throw new Error(`${product} delivery not recorded: ${text} (is the channel Connected?)`); }
}

async function deliverEmail(payload) {
  const raw = JSON.stringify(payload);
  const ts = Math.floor(Date.now() / 1000).toString();
  const signature = 'v1=' + crypto.createHmac('sha256', state.email.secret).update(`${ts}.${raw}`).digest('hex');
  const res = await fetch(`${API}/api/webhooks/email/${state.email.endpointId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Webhook-Timestamp': ts, 'X-Webhook-Signature': signature, 'X-Webhook-Event': 'inbound' },
    body: raw,
  });
  if (!res.ok) { throw new Error(`email delivery → ${res.status} ${await res.text()}`); }
}

async function seedWhatsApp() {
  const phoneNumberId = CHANNELS.WhatsApp.externalAccountId;
  for (const s of SCENARIOS.WhatsApp) {
    const from = s.known ? s.from : who(s.from);
    for (const [ago, content] of s.messages) {
      const message = { from, id: nextId('wamid.SEED'), timestamp: String(Math.floor(minutesAgo(ago) / 1000)) };
      if (typeof content === 'string') { Object.assign(message, { type: 'text', text: { body: content } }); }
      else { Object.assign(message, { type: 'image', image: { id: nextId('media'), mime_type: 'image/jpeg', caption: content.image } }); }
      await deliverMeta('whatsapp', {
        object: 'whatsapp_business_account',
        entry: [{ id: '900800700600', changes: [{ field: 'messages', value: {
          messaging_product: 'whatsapp', metadata: { display_phone_number: '15550100', phone_number_id: phoneNumberId },
          contacts: [{ profile: { name: s.name }, wa_id: from }], messages: [message],
        } }] }],
      });
    }
    console.log(`  WhatsApp  · ${s.kind.padEnd(18)} ${s.name}`);
  }
}

async function seedMessenger(product, object) {
  const accountId = CHANNELS[product].externalAccountId;
  for (const s of SCENARIOS[product]) {
    const from = s.known ? s.from : who(s.from);
    for (const [ago, content] of s.messages) {
      const message = typeof content === 'string'
        ? { mid: nextId('m_SEED'), text: content }
        : { mid: nextId('m_SEED'), attachments: [{ type: content.attachment, payload: { url: 'https://example.invalid/media' } }] };
      await deliverMeta(product.toLowerCase(), {
        object,
        entry: [{ id: accountId, time: Date.now(), messaging: [
          { sender: { id: from }, recipient: { id: accountId }, timestamp: minutesAgo(ago), message } ] }],
      });
    }
    console.log(`  ${product.padEnd(9)} · ${s.kind.padEnd(18)} customer ${from}`);
  }
}

async function seedEmail() {
  const mailbox = CHANNELS.Email.externalAccountId;
  for (const s of SCENARIOS.Email) {
    const from = FRESH && !s.known ? s.from.replace('@', `+${RUN}@`) : s.from;
    let first = null;
    for (const [ago, text] of s.messages) {
      const messageId = `<${nextId('seed.')}@${from.split('@')[1]}>`;
      await deliverEmail({
        recipient: mailbox, messageId, from: { address: from, name: s.name }, to: [mailbox],
        subject: first ? `Re: ${s.subject}` : s.subject, text, date: new Date(minutesAgo(ago)).toISOString(),
        ...(first ? { inReplyTo: first, references: [first] } : {}),
      });
      first ??= messageId;
    }
    console.log(`  Email     · ${s.kind.padEnd(18)} ${s.name} <${from}>`);
  }
}

(async () => {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health) { throw new Error(`The API is not answering on ${API}. Start it with tools/omnichannel/start-api.ps1.`); }
  adminToken = (await call('POST', `${API}/api/dev/token`, { user: 'admin' }, { token: '' })).json.accessToken;

  console.log('Set-up');
  await ensureChannels();
  await ensureCustomer();

  console.log('Deliveries (signed webhooks)');
  await seedWhatsApp();
  await seedMessenger('Facebook', 'page');
  await seedMessenger('Instagram', 'instagram');
  await seedEmail();

  const page = (await call('GET', `${CRM}/Conversations/v1?pageSize=100&status=Open,Pending`)).json;
  const byChannel = {};
  for (const c of page.items) { byChannel[c.channelType] = (byChannel[c.channelType] ?? 0) + 1; }
  const linked = page.items.filter(c => c.contactId).length;
  console.log(`\nOpen/pending conversations: ${page.totalCount} ${JSON.stringify(byChannel)}; auto-linked to a contact: ${linked}`);
  console.log('Open http://localhost:4236/crm/conversations');
})().catch(error => { console.error(`\nFAILED: ${error.message}`); process.exit(1); });
