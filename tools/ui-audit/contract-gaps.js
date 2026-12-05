// For every POST/PUT in the client's request contract (generated + MYCRM_REQUEST_FIELDS), the backend endpoint on that
// route, its [FromBody] record, and the record's parameters the client never sends. A parameter is flagged REQUIRED when
// it is a non-nullable reference/Guid without a default (MVC refuses its absence) or its validator has NotEmpty/NotNull.
// Usage: node contract-gaps.js <repo>
const fs = require('fs');
const path = require('path');
const repo = process.argv[2];
const gen = fs.readFileSync(path.join(repo, 'ClientApp/src/app/pages/CRM/api/crm-api.contract.generated.ts'), 'utf8');
const own = fs.readFileSync(path.join(repo, 'ClientApp/src/app/pages/CRM/api/crm-api.contract.ts'), 'utf8');
const contracts = {};
for (const m of gen.matchAll(/'((?:POST|PUT) [A-Za-z]+(?:\/[A-Za-z]+)?)': \{ schema: '[^']*', fields: \{([^}]*)\}/g)) {
  contracts[m[1]] = new Set([...m[2].matchAll(/(\w+):/g)].map(x => x[1].toLowerCase()));
}
const overlay = own.match(/MYCRM_REQUEST_FIELDS[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1] ?? '';
for (const m of overlay.matchAll(/'((?:POST|PUT) [A-Za-z]+(?:\/[A-Za-z]+)?)': \{([^}]*)\}/g)) {
  [...m[2].matchAll(/(\w+):/g)].forEach(x => contracts[m[1]]?.add(x[1].toLowerCase()));
}

const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (!/\\(bin|obj|Migrations)$/.test(p)) walk(p); } else if (p.endsWith('.cs')) files.push(p); } })(path.join(repo, 'Services/CRM'));
const sources = files.map(f => ({ f, t: fs.readFileSync(f, 'utf8') }));
const records = {};
for (const { t } of sources) {
  for (const m of t.matchAll(/public (?:sealed )?record (\w+)\(([\s\S]*?)\)\s*(?::|;|\{)/g)) {
    if (!records[m[1]]) records[m[1]] = m[2].replace(/\/\/.*$/gm, '');
  }
}
const validators = {};
for (const { t } of sources) {
  for (const m of t.matchAll(/AbstractValidator<(\w+)>([\s\S]*?)\n\}/g)) validators[m[1]] = (validators[m[1]] ?? '') + m[2];
}

const out = [];
if (process.env.VERBOSE) console.error('contract keys: ' + Object.keys(contracts).length + ' ' + Object.keys(contracts).join(', '));
for (const [key, fields] of Object.entries(contracts)) {
  const [verb, path0] = key.split(' ');
  const [entity, action] = path0.split('/');
  const route = entity + '/v1' + (action ? '/' + action : '');
  // The endpoint whose route is {entity}/v1 with this verb and a [FromBody] parameter.
  let bodyType = null;
  for (const { t } of sources) {
    const routeHere = new RegExp(`Route\\(\\$?"[^"]*/${route}"\\)`).test(t) || new RegExp(`Http${verb === 'POST' ? 'Post' : 'Put'}\\(\\$?"~?[^"]*/${route}"\\)`).test(t);
    if (!routeHere) continue;
    const m = t.match(new RegExp(`\\[Http${verb === 'POST' ? 'Post' : 'Put'}(?:\\(\\$?"~?[^"]*/${route}"\\))?\\][\\s\\S]{0,400}?\\[FromBody\\]\\s*(\\w+)`));
    if (m) { bodyType = m[1]; break; }
  }
  if (!bodyType) { out.push(`${key}: (no REST endpoint found)`); continue; }
  const params = records[bodyType];
  if (!params) { out.push(`${key}: body ${bodyType} (record not parsed)`); continue; }
  const v = validators[bodyType] ?? '';
  if (process.env.VERBOSE) console.error(key + " -> " + bodyType);
  const missing = [];
  for (const p of params.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = p.match(/^([\w.<>?\[\]]+)\s+(\w+)(\s*=.*)?$/);
    if (!m) continue;
    const [, type, name, def] = m;
    if (fields.has(name.toLowerCase())) continue;
    const nonNullable = !type.endsWith('?') && !def && /^(string|Guid|DateTime)$/.test(type);
    const validated = new RegExp(`x\\.${name}\\)\\s*\\.(NotEmpty|NotNull)`).test(v);
    if (nonNullable || validated) missing.push(`${name}${nonNullable ? ' [MVC-required]' : ''}${validated ? ' [validator]' : ''}`);
  }
  if (missing.length) out.push(`${key}: body ${bodyType} - REQUIRED but never sent: ${missing.join(', ')}`);
}
console.log(out.sort().join('\n'));
