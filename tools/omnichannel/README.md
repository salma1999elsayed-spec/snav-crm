# Omnichannel inbox: local testing (E-Commerce)

Test `/crm/conversations` end to end on WhatsApp, Facebook Messenger, Instagram and e-mail, either with **simulated
deliveries** (no accounts needed) or with **real webhooks** from Meta and a mail service.

| File | What it does |
|---|---|
| `mock-providers.js` | Local stand-ins for Meta's Graph API (`:5099`) and an SMTP server (`:2525`). Replies "sent" there are printed and appended to `outbox.jsonl`. A reply containing `#fail` is refused, to show a failed delivery. |
| `start-api.ps1` | Starts the API on `:5041` with local Meta app secrets and the Graph API pointed at the mock. `-User manager\|admin\|rep` picks the dev auto sign-in; `-RealGraph` keeps Meta's real Graph API. |
| `seed-ecommerce.js` | Creates the store's four channels (Connected) and a known customer (account, contact Sara Khalil, order NT-10482). Then posts 16 signed deliveries, 4 per channel: a sizing/availability question, an order status/shipping inquiry, a complaint/return, and a high-intent buyer. Some are past the 15-minute first-response SLA. `--fresh` uses new customers. |
| `check-inbox.js` | 42 API checks: filters and search, auto-link, e-mail threading, replies on all four channels, a failed delivery, the SLA sweep, assign/pending/close/reopen, Order link, create case/contact/lead, and webhook signature and verification refusals. It changes the seeded conversations, so run the seed with `--fresh` before running it again. |
| `configure-real-channels.ps1` | Real accounts: sets the Meta app secret, verify token and public tunnel address in the API user-secrets (hidden prompts or env vars; nothing on a command line, nothing printed), starts the API without mocks (`-Start`), and creates the real channels through the API (`-Channels`; tokens and mailbox passwords are stored encrypted). `-Show` lists the key names that are set. |
| `ui-inbox.js` | Drives the page in headless Edge (list, channel filters, search, the SLA filter, opening a thread, replying, the Order link search, the Create case form) and fails on any console error or failed API call. |

## Simulated run (no external accounts)

```powershell
# 1. the mocks (keep this window open)
node tools/omnichannel/mock-providers.js
# 2. the API with local Meta secrets and the mock Graph API (another window)
.\tools\omnichannel\start-api.ps1            # dev auto sign-in as manager
# 3. the client as usual (http://localhost:4236), then:
node tools/omnichannel/seed-ecommerce.js
node tools/omnichannel/check-inbox.js        # optional: API checks
node tools/omnichannel/ui-inbox.js           # optional: browser checks
```

Open <http://localhost:4236/crm/conversations>. Replies go to the mocks: watch the `mock-providers.js` window or
`outbox.jsonl`. The SLA sweep runs every minute, so overdue conversations turn "SLA breached" within a minute.

## How deliveries reach the API (`localhost:5041`)

| Channel | Callback | Signature | Routed by |
|---|---|---|---|
| WhatsApp | `POST /api/webhooks/whatsapp` | `X-Hub-Signature-256: sha256=HMAC(app secret, raw body)` | `metadata.phone_number_id` → the Connected WhatsApp channel with that account id |
| Facebook Messenger | `POST /api/webhooks/facebook` (`object=page`) | same (same Meta app) | `entry.id` = the Page id |
| Instagram | `POST /api/webhooks/instagram` (`object=instagram`) | same | `entry.id` = the Instagram professional account id |
| E-mail | `POST /api/webhooks/email/{endpointId}` (normalized e-mail JSON) | `X-Webhook-Timestamp` + `X-Webhook-Signature: v1=HMAC(endpoint secret, "{ts}.{body}")` | the workspace endpoint linked to the mailbox channel |

Meta's callback verification is `GET {callback}?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…`, answered with
the challenge when the verify token matches. A Meta callback answers 404 until `AppSecret` and `VerifyToken` are set.
Facebook and Instagram fall back to the WhatsApp section's values, since it is the same Meta app. Deliveries are
anonymous in every environment, even with dev auto sign-in on, so webhook-created conversations start unassigned.

## Real accounts in local dev

Meta needs a public HTTPS address. E-mail does not: IMAP reads the mailbox from your machine.

### Keys

| Where | Key | Value |
|---|---|---|
| user-secrets | `WhatsApp:AppSecret` | Meta app › App settings › Basic › App secret (the one Meta app for WhatsApp, Messenger and Instagram) |
| user-secrets | `WhatsApp:VerifyToken` | a long random string you choose (the script generates one); the same value goes into Meta's webhook settings |
| user-secrets | `Webhooks:PublicBaseUrl` | your tunnel, e.g. `https://abc.trycloudflare.com` |
| user-secrets (optional) | `Facebook:AppSecret` / `:VerifyToken`, `Instagram:AppSecret` / `:VerifyToken` | only if those are separate Meta apps (`-SeparateApps`) |
| channel (encrypted in the database) | WhatsApp | phone number ID + a System User access token |
| channel | Facebook | Page ID + Page access token |
| channel | Instagram | Instagram professional account ID + its access token |
| channel | Email | mailbox address + SMTP (and IMAP) host, port, username, password |

Per-channel tokens and passwords are not user-secrets: each channel keeps its own, encrypted (Data Protection), set in
Settings › Channels or by `configure-real-channels.ps1 -Channels`.

### Callback URLs (paste into the Meta app › Webhooks)

| Product | Callback URL | Subscribe to |
|---|---|---|
| WhatsApp | `https://<tunnel>/api/webhooks/whatsapp` | `messages` |
| Messenger (Page) | `https://<tunnel>/api/webhooks/facebook` | `messages`, `messaging_postbacks` |
| Instagram | `https://<tunnel>/api/webhooks/instagram` | `messages`, `messaging_postbacks` |

Verify token: the `WhatsApp:VerifyToken` value (on your clipboard after the script sets it). Meta signs every delivery
with the app secret (`X-Hub-Signature-256: sha256=<HMAC-SHA256(app secret, raw body)>`); a wrong or missing signature
is refused with 401 before anything is read.

### First live test, step by step

1. Tunnel: `cloudflared tunnel --url http://localhost:5041` (or `ngrok http 5041`). Note its https address. A quick
   tunnel's address changes on every start: repeat step 2 with the new one.
2. Secrets: `.\tools\omnichannel\configure-real-channels.ps1 -PublicBaseUrl https://<tunnel>`. It prompts for the app
   secret (hidden) and the verify token (Enter generates one and puts it on the clipboard).
3. API: `.\tools\omnichannel\configure-real-channels.ps1 -Start -DevUser admin`. This clears the mock settings, uses
   the real Graph API, and signs in as admin, so Settings › Channels opens. Use `-DevUser manager` for everyday use.
4. Channels: in another window run `.\tools\omnichannel\configure-real-channels.ps1 -Channels`, or use Settings ›
   Channels › New channel. Each channel is health-checked and must show Connected.
5. Settings › Channels › **Live setup**: "Test through the tunnel" for each product must say Verified.
6. Meta app › Webhooks: paste the callback URL and the verify token, then "Verify and save". Live setup shows
   "Meta verification: accepted".
7. Send a message to your WhatsApp number, Page or Instagram account from another account. Live setup shows the
   delivery, and the conversation appears in `/crm/conversations`. Reply from there within 24 hours.
   - If Live setup says "Meta sent a message for <id>, but no Connected channel has that ID", the channel's ID is wrong.
     Use that ID.
   - If it says "Signature missing or wrong", the app secret is not the one of the Meta app that sends.
8. E-mail: create the Email channel with IMAP (Gmail: `smtp.gmail.com` 587 STARTTLS and `imap.gmail.com` 993 SSL, with
   an **app password**). Send it an e-mail and press the inbox icon ("Check inbox now"), or wait a minute. Reply from
   the inbox. Your answer threads by In-Reply-To / References and "Re: subject", and the customer's reply comes back
   to the same conversation.

Notes:
- Mail is read from the last 2 days (or since the channel was created) and marked read once stored, so use a mailbox
  meant for this.
- Outlook.com and Microsoft 365 no longer accept passwords for IMAP/SMTP (OAuth only, not supported yet). Use Gmail,
  Zoho, Fastmail or your host's mailbox.
- WhatsApp test numbers only deliver to phone numbers added as recipients in the Meta app. An app in Development mode
  only receives Messenger/Instagram messages from people with a role on the app.
- Replies are accepted within 24 hours of the customer's last message; WhatsApp templates (outside the window) are not
  supported yet.
- Messenger and Instagram send no customer name: the inbox shows "Facebook customer ·1234" until a lead or contact is
  linked.
- The seeded "Nile Threads" channels use made-up IDs and mock tokens: they never match a real account. They have
  conversations, so they cannot be deleted; they do not affect real channels.
- Live setup's activity is kept in memory: restarting the API clears it.
