import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideAllPermissions } from '../permission/permission.testing';
import { SettingsModule } from './settings.module';
import { SettingsComponent, settingRow, settingValue } from './settings.component';

/** A workspace parameter with choices, as the server answers it (ModuleParameters/v1/all). */
const DUPLICATES = {
  id: '1c2d3e4f-0000-4000-8000-000000000001', name: 'LeadDuplicateRule', value: 'Warn', valueType: 2,
  description: 'What a lead like an existing one does.', displayName: 'Duplicate leads', editor: 1, category: 'Leads',
  options: { Warn: 'Warn', Block: 'Block' }, isHidden: false,
};
const FLAG = { id: '1c2d3e4f-0000-4000-8000-000000000002', name: 'RequireCloseReason', value: '1', valueType: 3, isHidden: false, category: 'Opportunities' };

/** A multi-select whose choices are one of the CRM's own lists. */
const SOURCES = {
  id: '5b8e1d7a-3c2f-4a69-b1e4-7f0d9c6a2e18', name: 'WebLeadSources', value: '', valueType: 2,
  description: 'The lead sources a web form may set.', displayName: 'Web lead sources', editor: 2,
  category: 'Leads', options: {}, isHidden: false, optionsSource: 'CRM/LeadSources/v1',
};
/** Parameters about systems outside MyCRM, which the page never offers. */
const EXTERNAL = [
  { id: '4f6a2c1e-8b3d-4e7a-9c05-2d1b7e9a3f64', name: 'IntegrationMode', value: 'Erp', valueType: 2, isHidden: false, category: 'Integration', options: { Erp: 'Erp' } },
  { id: '059f5ee0-f875-4bd8-a279-fd66c7083d10', name: 'IsLinkedWithSNavCompany', value: '0', valueType: 3, isHidden: false },
  { ...SOURCES, id: '9a9a9a9a-0000-4000-8000-000000000009', name: 'ItemTypes', optionsSource: 'GNavWarehouse/ItemTypes/v1' },
];
const WEB = 'a1f0c2d4-1111-4b6e-9a01-0c3d5e7f9a11';
const EVENT = 'b2e1d3c5-2222-4c7f-8b12-1d4e6f8a0b22';
const RETIRED = 'c3d2e4f6-3333-4d80-9c23-2e5f7a9b1c33';
const GONE = 'd4e3f5a7-4444-4e91-8d34-3f6a8b0c2d44';
/** CRM/LeadSources/v1/lookup/all: the active sources only, as "code~description". */
const LISTED = {
  status: 200, data: { items: [
    { id: WEB, text: 'Web~Web', kv: { code: 'Web' } },
    { id: EVENT, text: 'EVT~Event', kv: { code: 'EVT' } },
  ] },
};

describe('CRM Settings', () => {
  it('edits options as a dropdown, a boolean as a switch, and saves the text the server takes', () => {
    const rule = settingRow(DUPLICATES);
    expect(rule.editor).toBe('dropdown');
    expect(rule.options).toEqual([{ value: 'Warn', label: 'Warn' }, { value: 'Block', label: 'Block' }]);
    expect(rule.value).toBe('Warn');

    const flag = settingRow(FLAG);
    expect(flag.editor).toBe('switch');
    expect(flag.value).toBeTrue();
    expect(settingValue({ ...flag, value: false })).toBe('false');
  });

  it('takes a multi-select before its options, value type or number, and keeps its value in one order', () => {
    expect(settingRow(SOURCES).editor).toBe('multiselect');
    expect(settingRow({ ...SOURCES, editor: 'MultiSelect', options: { [EVENT]: 'Event' } }).editor).toBe('multiselect');
    expect(settingRow({ ...SOURCES, valueType: 3 }).editor).toBe('multiselect');
    expect(settingRow({ ...SOURCES, valueType: 1 }).editor).toBe('multiselect');
    expect(settingRow({ ...SOURCES, editor: 0, valueType: 1 }).editor).toBe('number');

    expect(settingRow({ ...SOURCES, value: null }).value).toEqual([]);
    expect(settingRow({ ...SOURCES, value: '' }).value).toEqual([]);
    const sources = settingRow({ ...SOURCES, value: `${WEB}, ${EVENT}` });
    expect(sources.value).toEqual([WEB, EVENT]);

    const picked = [EVENT, WEB];
    expect(settingValue({ ...sources, value: picked })).toBe(`${WEB},${EVENT}`);
    expect(picked).toEqual([EVENT, WEB]);
    expect(settingValue({ ...sources, value: [] })).toBe('');
    expect(settingValue({ ...sources, value: null })).toBe('');
  });

  describe('the page', () => {
    let http: HttpTestingController;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [SettingsModule],
        providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideAllPermissions()],
      }).compileComponents();
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    /** The page with these parameters read, and the lead sources' row on it. */
    async function open(params: any[]) {
      const fixture = TestBed.createComponent(SettingsComponent);
      const page = fixture.componentInstance;
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush({ status: 200, data: { items: params } });
      await fixture.whenStable();
      fixture.detectChanges();
      const row = page.groups.flatMap(g => g.rows).find(r => r.param.name === 'WebLeadSources')!;
      return { fixture, page, row };
    }

    function expectList() {
      const req = http.expectOne(r => r.url.endsWith('CRM/LeadSources/v1/lookup/all'));
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});
      return req;
    }

    /** ngModel hands a value to its control a tick later, so the chips are drawn on the pass after that. */
    async function settle(fixture: ComponentFixture<SettingsComponent>) {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    function chips(fixture: ComponentFixture<SettingsComponent>): string[] {
      return Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.p-multiselect-token-label')).map(c => c.textContent!.trim());
    }

    it('shows the calm empty card, no error, when the server has no module parameter endpoint', async () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all'))
        .flush({ title: 'Not Found', status: 404, detail: 'Not Found' }, { status: 404, statusText: 'Not Found' });
      await fixture.whenStable();
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      expect(fixture.componentInstance.loadError).toBe('');
      expect(element.querySelector('[role=alert]')).toBeNull();
      expect(element.textContent).toContain('There is nothing to set yet.');
    });

    it('still reports a real failure to read the settings', async () => {
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.loadError).not.toBe('');
      expect((fixture.nativeElement as HTMLElement).querySelector('[role=alert]')).not.toBeNull();
    });

    it('offers nothing about a system outside MyCRM (an ERP, an HR company), and reads none of their lists', async () => {
      const { fixture, page } = await open(EXTERNAL);
      expect(page.groups).toEqual([]);
      expect(fixture.nativeElement.textContent).toContain('There is nothing to set yet.');
      http.expectNone(r => r.url.includes('GNavWarehouse'));
    });

    it('lists what a person sets, by category, and saves a changed value through ModuleParameters/v1', async () => {
      const { fixture, page } = await open([DUPLICATES, FLAG, ...EXTERNAL.slice(0, 2)]);

      expect(page.groups.map(g => [g.category, g.rows.map(r => r.param.name)]))
        .toEqual([['Leads', ['LeadDuplicateRule']], ['Opportunities', ['RequireCloseReason']]]);
      expect(fixture.nativeElement.textContent).toContain('Duplicate leads');

      const row = page.groups[0].rows[0];
      page.onValueChange(row, 'Block');
      expect(page.changedRows.length).toBe(1);
      page.save();
      const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('ModuleParameters/v1/'));
      expect(put.request.body).toEqual(jasmine.objectContaining({ id: DUPLICATES.id, name: 'LeadDuplicateRule', value: 'Block', valueType: 2 }));
      put.flush({ status: 200, data: { ...DUPLICATES, value: 'Block' } });
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush({ status: 200, data: { items: [{ ...DUPLICATES, value: 'Block' }] } });
      expect(page.changedRows.length).toBe(0);
    });

    it('reads a multi-select\'s choices from its optionsSource, as "Description (code)", and the same choices in another order are no change', async () => {
      const { fixture, page, row } = await open([{ ...SOURCES, value: `${WEB},${EVENT}` }]);
      expect(row.optionsLoading).toBeTrue();
      expectList().flush(LISTED);
      await settle(fixture);

      expect(row.optionsLoading).toBeFalse();
      expect(row.options).toEqual([{ value: WEB, label: 'Web' }, { value: EVENT, label: 'Event (EVT)' }]);
      expect(chips(fixture)).toEqual(['Web', 'Event (EVT)']);

      page.onValueChange(row, [EVENT, WEB]);
      expect(page.changedRows.length).toBe(0);
    });

    it('names a chosen entry the list leaves out from its own row, or as gone, so it can be removed but not chosen again', async () => {
      const { fixture, page, row } = await open([{ ...SOURCES, value: `${GONE},${WEB},${RETIRED},${EVENT}` }]);
      expectList().flush(LISTED);
      const byIds = http.expectOne(r => r.url.endsWith('CRM/LeadSources/v1/getallbyids'));
      expect(byIds.request.body).toEqual({ ids: [GONE, RETIRED] });
      byIds.flush({ status: 200, data: { items: [{ id: RETIRED, code: 'OLD', description: 'Old fair', isActive: false }] } });
      await settle(fixture);

      expect(row.options.slice(2)).toEqual([
        { value: GONE, label: 'No longer in the list' },
        { value: RETIRED, label: 'Old fair (OLD), disabled' },
      ]);
      // Four chips: past PrimeNG's default of 3, chip mode would drop the rest without a word.
      expect(chips(fixture)).toEqual(['No longer in the list', 'Web', 'Old fair (OLD), disabled', 'Event (EVT)']);

      page.onValueChange(row, [WEB]);
      expect(row.options.filter(o => o.disabled).map(o => o.value)).toEqual([GONE, RETIRED]);
      await settle(fixture);
      // Ctrl+A takes every choice that is not disabled: the listed entries, not the removed ones.
      const input: HTMLElement = fixture.nativeElement.querySelector('p-multiselect input[role="combobox"]');
      input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', ctrlKey: true, bubbles: true }));
      expect(row.value).toEqual([WEB, EVENT]);

      page.discard();
      expect(row.options.some(o => o.disabled)).toBeFalse();
      page.onValueChange(row, [WEB]);
      page.save();
      const put = http.expectOne(r => r.method === 'PUT');
      expect(put.request.body.value).toBe(WEB);
      put.flush({ status: 200, data: {} });
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush({ status: 200, data: { items: [DUPLICATES] } });
    });

    it('names a chosen entry the list leaves out as disabled or gone when it cannot be read by id', async () => {
      const { fixture, row } = await open([{ ...SOURCES, value: `${GONE},${EVENT}` }]);
      expectList().flush(LISTED);
      http.expectOne(r => r.url.endsWith('CRM/LeadSources/v1/getallbyids'))
        .flush({ status: 500, errors: { message: 'Down.' } }, { status: 500, statusText: 'Internal Server Error' });
      await settle(fixture);

      expect(row.optionsError).toBe('');
      expect(row.options.slice(2)).toEqual([{ value: GONE, label: 'Disabled or no longer in the list' }]);
      expect(chips(fixture)).toEqual(['Disabled or no longer in the list', 'Event (EVT)']);
    });

    it('says why the list could not be read, and the row cannot be changed until it is', async () => {
      const { fixture, page, row } = await open([{ ...SOURCES, value: EVENT }]);
      expectList().flush({ status: 503, errors: { message: 'The list did not answer.' } }, { status: 503, statusText: 'Service Unavailable' });
      await settle(fixture);

      expect(row.optionsError).toBe('The list did not answer.');
      expect(fixture.nativeElement.textContent).toContain('The list did not answer.');
      expect(fixture.nativeElement.querySelector('p-multiselect')).toBeNull();
      expect(page.changedRows).toEqual([]);

      const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
      buttons.find(b => b.textContent!.includes('Try again'))!.click();
      expectList().flush(LISTED);
      await settle(fixture);
      expect(row.optionsError).toBe('');
      expect(chips(fixture)).toEqual(['Event (EVT)']);
    });

    it('offers no choices, nor a retry, for a multi-select without an optionsSource', async () => {
      const { fixture, row } = await open([{ ...SOURCES, value: EVENT, optionsSource: null }]);
      await settle(fixture);

      expect(row.optionsError).toBe('There is no list to choose from.');
      expect(fixture.nativeElement.textContent).toContain('There is no list to choose from.');
      expect(fixture.nativeElement.querySelector('p-multiselect')).toBeNull();
      const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
      expect(buttons.some(b => b.textContent!.includes('Try again'))).toBeFalse();
      http.expectNone(r => r.url.includes('LeadSources'));
    });

    it('saves an empty value when every choice is cleared', async () => {
      const { page, row } = await open([{ ...SOURCES, value: EVENT }]);
      expectList().flush(LISTED);

      page.onValueChange(row, []);
      expect(page.changedRows).toEqual([row]);
      page.save();
      const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('ModuleParameters/v1/'));
      expect(put.request.body).toEqual(jasmine.objectContaining({ id: SOURCES.id, name: 'WebLeadSources', value: '', valueType: 2 }));
      put.flush({ status: 200, data: { ...SOURCES, value: '' } });
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush({ status: 200, data: { items: [SOURCES] } });
      expectList().flush(LISTED);
      expect(page.changedRows.length).toBe(0);
    });
  });

  describe('admin links', () => {
    async function openAs(admin: boolean) {
      await TestBed.configureTestingModule({
        imports: [SettingsModule],
        providers: [
          provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
          provideAllPermissions(admin),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(SettingsComponent);
      fixture.detectChanges();
      const http = TestBed.inject(HttpTestingController);
      http.expectOne(r => r.url.endsWith('ModuleParameters/v1/all')).flush({ status: 200, data: { items: [DUPLICATES] } });
      await fixture.whenStable();
      fixture.detectChanges();
      http.verify();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows workspace admins the link to the audit log', async () => {
      const element = await openAs(true);
      const link = element.querySelector<HTMLAnchorElement>('[data-test=audit-log-link]');
      expect(link).not.toBeNull();
      expect(link!.getAttribute('href')).toBe('/crm/settings/audit-log');
      expect(link!.textContent).toContain('Audit log');
      expect(element.querySelector('[data-test=admin-links]')?.textContent).toContain('Administration');
      const fields = element.querySelector<HTMLAnchorElement>('[data-test=custom-fields-link]');
      expect(fields!.getAttribute('href')).toBe('/crm/settings/custom-fields');
      expect(fields!.textContent).toContain('Custom fields');
      const channels = element.querySelector<HTMLAnchorElement>('[data-test=channels-link]');
      expect(channels!.getAttribute('href')).toBe('/crm/settings/channels');
      expect(channels!.textContent).toContain('Channels');
      const workflows = element.querySelector<HTMLAnchorElement>('[data-test=workflows-link]');
      expect(workflows!.getAttribute('href')).toBe('/crm/settings/workflows');
      expect(workflows!.textContent).toContain('Workflows');
    });

    it('shows other staff no admin links', async () => {
      const element = await openAs(false);
      expect(element.querySelector('[data-test=admin-links]')).toBeNull();
      expect(element.querySelector('[data-test=audit-log-link]')).toBeNull();
      expect(element.querySelector('[data-test=custom-fields-link]')).toBeNull();
      expect(element.querySelector('[data-test=channels-link]')).toBeNull();
      expect(element.querySelector('[data-test=workflows-link]')).toBeNull();
      expect(element.textContent).toContain('Duplicate leads'); // the settings themselves are there
    });
  });
});
