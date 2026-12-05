// Static scan: every API call site in ClientApp/src/app vs the backend's Swagger routes.
// Usage: node scan-calls.js <appDir> <routes.txt> <out.json>
const fs = require('fs');
const path = require('path');
const [appDir, routesFile, outFile] = process.argv.slice(2);

const routes = fs.readFileSync(routesFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(l => {
  const [method, p] = l.trim().split(' ');
  const m = p.match(/^\/api\/\{__tenant__\}\/([^/]+)\/(.*)$/);
  if (!m) return { method, module: null, rest: p };
  return { method, module: m[1], rest: m[2] };
});
const toRegex = rest => new RegExp('^' + rest.split('/').map(s => /^\{.*\}$/.test(s) ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/') + '/?$', 'i');
const compiled = routes.filter(r => r.module).map(r => ({ ...r, re: toRegex(r.rest) }));

function match(module, rest, method) {
  const cands = compiled.filter(r => r.module.toLowerCase() === module.toLowerCase() && r.re.test(rest));
  if (!cands.length) return 'MISSING';
  if (method && !cands.some(r => r.method === method)) return `WRONG_METHOD(${cands.map(c => c.method).join('/')})`;
  return 'OK';
}

const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.ts') && !p.endsWith('.spec.ts') && !p.endsWith('.testing.ts')) files.push(p);
  }
})(appDir);

const out = [];
const lit = s => s == null ? null : s.replace(/\$\{[^}]*\}/g, '{p}');
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(appDir, file).replace(/\\/g, '/');
  const lineOf = i => src.slice(0, i).split('\n').length;
  const methodNear = i => {
    const before = src.slice(Math.max(0, i - 160), i);
    const m = [...before.matchAll(/\.(get|post|put|delete|patch)\s*(<[^>]*>)?\s*\(\s*$/gi)].pop()
      || [...before.matchAll(/\.(get|post|put|delete|patch)\s*(<[^(]*>)?\s*\(/gi)].pop();
    return m ? m[1].toUpperCase() : null;
  };
  // getUrl('Entity'[, 'Module']) [+ 'suffix' | + `suffix`]
  for (const m of src.matchAll(/getUrl\(\s*(['"`])([^'"`]+)\1\s*(?:,\s*(['"`])([^'"`]+)\3\s*)?\)/g)) {
    const entity = m[2], module = m[4] || 'CRM';
    // Follow "+ 'lit'", "+ `tpl`" and "+ expr" pieces (an expression is one path value).
    let i = m.index + m[0].length, suffix = '';
    for (let n = 0; n < 4; n++) {
      const tail = src.slice(i);
      const plus = tail.match(/^\s*\+\s*/);
      if (!plus) break;
      i += plus[0].length;
      const t = src.slice(i);
      const s = t.match(/^(['"`])((?:(?!\1)[^\\]|\\.)*)\1/);
      if (s) { suffix += lit(s[2]); i += s[0].length; continue; }
      const e = t.match(/^[\w.$?!]+(\([^()]*\))?/);
      if (e) { suffix += '{p}'; i += e[0].length; continue; }
      break;
    }
    const rest = `${entity}/v1/${suffix}`.replace(/\/+$/, '').replace(/\?.*$/, '');
    const method = methodNear(m.index);
    out.push({ file: rel, line: lineOf(m.index), kind: 'getUrl', module, entity, suffix, method, status: match(module, rest, method) });
  }
  // `${getUrl('E')}suffix`
  for (const m of src.matchAll(/\$\{\s*getUrl\(\s*(['"])([^'"]+)\1\s*(?:,\s*(['"])([^'"]+)\3\s*)?\)\s*\}([^`]*)`/g)) {
    const entity = m[2], module = m[4] || 'CRM', suffix = lit(m[5]);
    const method = methodNear(m.index);
    out.push({ file: rel, line: lineOf(m.index), kind: 'getUrl-tpl', module, entity, suffix, method, status: match(module, `${entity}/v1/${suffix}`.replace(/\/+$/, ''), method) });
  }
  // getUrl(variable)
  for (const m of src.matchAll(/getUrl\(\s*([A-Za-z_][\w.]*)\s*[,)]/g)) {
    out.push({ file: rel, line: lineOf(m.index), kind: 'getUrl-dynamic', module: '?', entity: m[1], suffix: null, method: methodNear(m.index), status: 'DYNAMIC' });
  }
  // shared helpers
  for (const m of src.matchAll(/postGetAll(?:<[^>]*>)?\(\s*[\w.]+\s*,\s*(['"])([^'"]+)\1/g)) {
    const e = m[2];
    const s = match('CRM', `${e}/v1/GetAll`, 'POST') === 'OK' || match('CRM', `${e}/v1/all`, 'POST') === 'OK' ? 'OK' : 'MISSING';
    out.push({ file: rel, line: lineOf(m.index), kind: 'postGetAll', module: 'CRM', entity: e, suffix: 'GetAll|all', method: 'POST', status: s });
  }
  for (const m of src.matchAll(/\.(page|count|pageFromAll)(?:<[^>]*>)?\(\s*(['"])([^'"]+)\2/g)) {
    const e = m[3], suffix = m[1] === 'pageFromAll' ? 'all' : 'page';
    out.push({ file: rel, line: lineOf(m.index), kind: m[1], module: 'CRM', entity: e, suffix, method: 'POST', status: match('CRM', `${e}/v1/${suffix}`, 'POST') });
  }
  for (const m of src.matchAll(/\.action(?:<[^>]*>)?\(\s*(['"])([^'"]+)\1\s*,\s*(['"])([^'"]+)\3/g)) {
    out.push({ file: rel, line: lineOf(m.index), kind: 'action', module: 'CRM', entity: m[2], suffix: m[4], method: 'POST', status: match('CRM', `${m[2]}/v1/${m[4]}`, 'POST') });
  }
}
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
const by = {};
for (const r of out) by[r.status] = (by[r.status] || 0) + 1;
console.log('call sites:', out.length, JSON.stringify(by));
