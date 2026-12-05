// The 24 call sites scan-calls.js reports as DYNAMIC (URL built at run time), resolved by hand to the concrete routes
// each one can call, and checked against the API's routes (as scan-calls.js does). The entity lists come from reading
// each site and its callers (2026-12-01); keep them in step when a site changes.
// Usage: node dynamic-calls.js <routes.txt>   (routes.txt: "METHOD /path" lines from /swagger/v1/swagger.json)
const fs = require('fs');
const routesFile = process.argv[2];
const routes = fs.readFileSync(routesFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(l => {
  const [method, p] = l.trim().split(' ');
  const m = p.match(/^\/api\/\{__tenant__\}\/([^/]+)\/(.*)$/);
  return m ? { method, module: m[1], rest: m[2] } : null;
}).filter(Boolean);
const toRegex = rest => new RegExp('^' + rest.split('/').map(s => /^\{.*\}$/.test(s) ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/') + '/?$', 'i');
const compiled = routes.map(r => ({ ...r, re: toRegex(r.rest) }));
const has = (method, rest) => compiled.some(r => r.module === 'CRM' && r.method === method && r.re.test(rest));

const ID = '00000000-0000-4000-8000-000000000001';
const lookups = ['AccountTypes', 'ActivityPrioritys', 'ActivityStates', 'ActivityTypes', 'LeadSources', 'LeadStates', 'LeadTypes',
  'OpportunityStages', 'OpportunityState', 'OpportunityTypes', 'Sectors', 'TaskPrioritys'];
const records = ['Leads', 'Accounts', 'Contacts', 'Opportunitys'];
const sites = [
  { site: 'accounts/account-lookups.service.ts:40, activities/activities.service.ts:228, leads/leads.service.ts:461, opportunities/opportnities.service.ts:34 (getAllLookup)',
    calls: lookups.map(e => ['POST', `${e}/v1/all`]) },
  { site: 'activities/activities.service.ts:94 (allRows)', calls: ['Activitys', 'Tasks'].map(e => ['POST', `${e}/v1/page`]) },
  { site: 'activities/activity-attendees/activity-attendee.service.ts:87 (candidates all)', calls: ['Leads', 'Contacts'].map(e => ['POST', `${e}/v1/all`]) },
  { site: 'activities/activity-attendees/activity-attendee.service.ts (ENTITY: list, add, remove)',
    calls: ['ActivityLeadAttendees', 'ActivityContactAttendees'].flatMap(e => [['POST', `${e}/v1/all`], ['POST', `${e}/v1`], ['DELETE', `${e}/v1/${ID}`]]) },
  { site: 'api/crm-api-client.service.ts:144 (url: getById, lookupAll, create, update, remove, command)',
    calls: [...records.flatMap(e => [['GET', `${e}/v1/${ID}`], ['POST', `${e}/v1`], ['PUT', `${e}/v1`], ['DELETE', `${e}/v1/${ID}`]]),
      ['POST', 'Sectors/v1/lookup/all'], ['POST', 'Leads/v1/ChangeLeadState'], ['POST', 'Leads/v1/ConvLeadToOpport'],
      ['POST', 'Opportunitys/v1/ChangeOpportunityState']] },
  { site: 'api/crm-get-all.ts:26,30 (postGetAll)', calls: [], note: 'resolved at each caller by scan-calls.js (kind postGetAll)' },
  { site: 'shared/server-paging.ts:75,80,89 (page, count, action)', calls: [], note: 'resolved at each caller by scan-calls.js (kinds page, count, action)' },
  { site: 'calendar/calendar.service.ts:81 (rows)', calls: ['Tasks', 'Activitys', 'Meetings'].map(e => ['POST', `${e}/v1/page`]) },
  { site: 'calendar/calendar.service.ts:170,174,187 (routeOf: Tasks, Meetings, Activitys)',
    calls: ['Tasks', 'Meetings', 'Activitys'].flatMap(e => [['GET', `${e}/v1/${ID}`], ['PUT', `${e}/v1`], ['DELETE', `${e}/v1/${ID}`]]) },
  { site: 'products/categories/category.service.ts:253 (readAll)', calls: ['Catalogs', 'Categories', 'ProductCategories'].map(e => ['POST', `${e}/v1/all`]) },
  { site: 'settings/settings.component.ts:88 (optionsSourceUrl)', calls: [['POST', 'LeadSources/v1/all']],
    note: 'other modules\' sources (GNavWarehouse/...) are not called: "A list another module keeps means nothing here"' },
  { site: 'shared/activity-delete.service.ts:21', calls: ['Activitys', 'Tasks'].map(e => ['DELETE', `${e}/v1/${ID}`]) },
  { site: 'shared/record-picker/crm-record-picker.component.ts:29,38 (search, byIds)',
    calls: ['Accounts', 'Contacts'].flatMap(e => [['POST', `${e}/v1/lookup/page`], ['POST', `${e}/v1/lookup/getallbyids`]]) },
  { site: 'shared/record-timeline.service.ts:250 (rowsOf)', calls: ['Activitys', 'Tasks'].map(e => ['POST', `${e}/v1/page`]) },
  { site: 'shared/lookup-select/lookup-list.service.ts:49,80 (entity="…" module="CRM"; LeadSources, LeadTypes, Accounts go through LookupsApi)',
    calls: ['ActivityPrioritys', 'ActivityStates', 'ActivityTypes', 'Contacts', 'Departments', 'LeadStates', 'TaskPrioritys', 'Users']
      .map(e => ['POST', `${e}/v1/all`]) },
];

let total = 0, missing = 0;
for (const s of sites) {
  const bad = s.calls.filter(([m, r]) => !has(m, r));
  total += s.calls.length; missing += bad.length;
  console.log(`${bad.length ? 'FAIL' : 'PASS'} ${s.site}: ${s.calls.length} routes${s.note ? ' (' + s.note + ')' : ''}${bad.length ? ' - MISSING ' + bad.map(b => b.join(' ')).join(', ') : ''}`);
}
console.log(`${total - missing} of ${total} resolved routes exist`);
