import { SimpleChange } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';

import { CrmCampaignSelectComponent } from './crm-campaign-select.component';
import { CrmNewCampaignDialogComponent } from './crm-new-campaign-dialog.component';

describe('CrmCampaignSelectComponent', () => {
  let list: jasmine.Spy<() => Observable<any[]>>;
  let select: CrmCampaignSelectComponent;

  beforeEach(() => {
    list = jasmine.createSpy('listCampaigns').and.returnValue(of([
      { id: 'c-off', name: 'Banner test', status: 'Aborted' },
      { id: 'c-on', name: 'Spring mailing', status: 'In Progress' },
    ]));
    select = new CrmCampaignSelectComponent({ listCampaigns: list } as any);
  });

  afterEach(() => select.ngOnDestroy());

  it('reads the campaigns from the server and lists closed ones last, where they cannot be picked', () => {
    select.closedDisabled = true;
    select.ngOnInit();
    expect(list).toHaveBeenCalledTimes(1);
    expect(select.options.map(o => [o.name, o.closed])).toEqual([['Spring mailing', false], ['Banner test', true]]);
    expect(select.loading).toBeFalse();
  });

  it('says why the campaigns could not be read, and reads them again on Try again', () => {
    list.and.returnValue(throwError(() => ({ status: 500, error: { title: 'Campaign service is down' } })));
    select.ngOnInit();
    expect(select.options).toEqual([]);
    expect(select.error).toBe('Campaign service is down');

    list.and.returnValue(of([{ id: 'c-on', name: 'Spring mailing', status: 'Planned' }]));
    select.load();
    expect(select.error).toBe('');
    expect(select.options.map(o => o.id)).toEqual(['c-on']);
  });

  it('names a new campaign after the search, and picks it once created', () => {
    select.ngOnInit();
    const picked: (string | null)[] = [];
    select.valueChange.subscribe(v => picked.push(v));
    select.typed = 'Autumn expo';
    select.openCreate();
    expect(select.creating).toBeTrue();
    expect(select.createName).toBe('Autumn expo');

    select.onCreated({ id: 'c-new', name: 'Autumn expo', status: 'Planned' });
    expect(picked).toEqual(['c-new']);
    expect(select.value).toBe('c-new');
    expect(select.options.some(o => o.id === 'c-new')).toBeTrue();
  });
});

describe('CrmNewCampaignDialogComponent', () => {
  let api: { createCampaign: jasmine.Spy };
  let dialog: CrmNewCampaignDialogComponent;
  const open = (name = '') => {
    dialog.initialName = name;
    dialog.visible = true;
    dialog.ngOnChanges({ visible: new SimpleChange(false, true, false) });
  };

  beforeEach(() => {
    api = { createCampaign: jasmine.createSpy('createCampaign') };
    dialog = new CrmNewCampaignDialogComponent(api as any);
  });

  it('needs a name, and an end on or after the start', () => {
    open();
    dialog.save();
    expect(api.createCampaign).not.toHaveBeenCalled();
    dialog.name = 'Expo';
    dialog.startDate = new Date('2030-02-01');
    dialog.endDate = new Date('2030-01-01');
    dialog.save();
    expect(dialog.datesWrong).toBeTrue();
    expect(api.createCampaign).not.toHaveBeenCalled();
  });

  it('creates the campaign on the server, hands it back and closes', () => {
    api.createCampaign.and.returnValue(of({ id: 'c-new', name: 'Expo', status: 'Planned' }));
    const created: any[] = [];
    const shown: boolean[] = [];
    dialog.created.subscribe(c => created.push(c));
    dialog.visibleChange.subscribe(v => shown.push(v));
    open('Expo');
    dialog.type = 'Event';
    dialog.save();
    expect(api.createCampaign).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'Expo', type: 'Event', status: 'Planned' }));
    expect(created.map(c => c.id)).toEqual(['c-new']);
    expect(shown).toEqual([false]);
  });

  it('stays open with the server\'s reason when it refuses, and keeps nothing', () => {
    api.createCampaign.and.returnValue(throwError(() => ({ status: 400, error: { errors: { Name: 'A campaign with this name exists.' } } })));
    const created: any[] = [];
    const shown: boolean[] = [];
    dialog.created.subscribe(c => created.push(c));
    dialog.visibleChange.subscribe(v => shown.push(v));
    open('Expo');
    dialog.save();
    expect(dialog.failure).toBe('A campaign with this name exists.');
    expect(dialog.saving).toBeFalse();
    expect(created).toEqual([]);
    expect(shown).toEqual([]);
  });
});
