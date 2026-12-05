import { SimpleChange } from '@angular/core';

import { CrmPageApi } from '../../pages/CRM/shared/server-paging';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedSummary, labelsSavedToast } from './assign-label-dialog.component';
import { LabelApiService } from './label-api.service';
import { LabelServerStub } from './label-server.testing';

const A1 = '00000000-0000-4000-8000-00000000a001';
const A2 = '00000000-0000-4000-8000-00000000a002';
const A3 = '00000000-0000-4000-8000-00000000a003';

describe('Assign Label', () => {
  let server: LabelServerStub;
  let api: LabelApiService;
  let dialog: AssignLabelDialogComponent;

  beforeEach(() => {
    server = new LabelServerStub();
    api = new LabelApiService(server.http as any, new CrmPageApi(server.http as any));
  });

  const open = (type: 'lead' | 'contact' | 'account' | 'opportunity', ids: string[]) => {
    dialog = new AssignLabelDialogComponent(api);
    dialog.recordType = type;
    dialog.selectedIds = ids;
    dialog.visible = true;
    dialog.ngOnChanges({ visible: new SimpleChange(false, true, false) });
  };
  const byName = (name: string) => dialog.labels.find(l => l.name === name)!;
  const saved = () => {
    let event: LabelsSaved | undefined;
    dialog.labelsSaved.subscribe(e => event = e);
    return () => event;
  };

  it('reads the labels and what the records carry from the server when it opens, with the carried ones checked', () => {
    const vip = server.seedLabel('VIP Client');
    server.seedLabel('Cold', '#3B82F6');
    server.seedAssignment(vip.id, 'opportunityId', A1);
    open('opportunity', [A1]);

    expect(server.calls.map(c => `${c.method} ${c.entity} ${c.suffix}`)).toEqual(['POST Labels all', 'POST LabelAssignments page']);
    expect(dialog.loading).toBeFalse();
    expect(dialog.stateOf(byName('VIP Client'))).toBe('all');
    expect(dialog.stateOf(byName('Cold'))).toBe('none');
    expect(dialog.chosenLabels.map(l => l.name)).toEqual(['VIP Client']);
    expect(dialog.hasChanges).toBeFalse();
  });

  it('says why the labels could not be read, and reads them again on Try again', () => {
    server.seedLabel('VIP Client');
    server.failingReads.add('Labels');
    open('account', [A1]);
    expect(dialog.loadError).toBe('Labels are not available right now.');
    expect(dialog.labels).toEqual([]);
    expect(dialog.canSave).toBeFalse();

    server.failingReads.clear();
    dialog.load();
    expect(dialog.loadError).toBe('');
    expect(dialog.labels.map(l => l.name)).toEqual(['VIP Client']);
  });

  it('takes an unchecked label (or its X) off the record on Save, and gives a checked one, on the server', () => {
    const vip = server.seedLabel('VIP Client');
    server.seedLabel('Cold');
    server.seedAssignment(vip.id, 'contactId', A1);
    open('contact', [A1]);
    const event = saved();

    dialog.remove(byName('VIP Client'));
    dialog.toggle(byName('Cold'));
    dialog.save();

    expect(server.labelNamesOf('contactId', A1)).toEqual(['Cold']);
    expect(event()!.added.map(l => l.name)).toEqual(['Cold']);
    expect(event()!.removed.map(l => l.name)).toEqual(['VIP Client']);
    expect(event()!.failed).toBeUndefined();
    expect(labelsSavedSummary(event()!)).toBe('Labels updated on 1 record: added Cold; removed VIP Client.');
    expect(dialog.visible).withContext('it closes').toBeFalse();
    expect(dialog.saving).toBeFalse();
  });

  it('shows a label only some selected records carry as partly checked, and leaves it as it is', () => {
    const vip = server.seedLabel('VIP Client');
    server.seedLabel('Hot');
    server.seedAssignment(vip.id, 'leadId', A1);
    open('lead', [A1, A2]);
    expect(dialog.stateOf(byName('VIP Client'))).toBe('some');

    dialog.toggle(byName('Hot'));
    dialog.save();
    expect(server.labelNamesOf('leadId', A1)).toEqual(['VIP Client', 'Hot']);
    expect(server.labelNamesOf('leadId', A2)).toEqual(['Hot']);
  });

  it('keeps what the user ticked while the list hands it the same selection as a new array', () => {
    // The lists bind [selectedIds]="getSelectedIds()": every change detection passes a new array.
    server.seedLabel('VIP Client');
    open('account', [A1, A2]);
    dialog.toggle(byName('VIP Client'));
    const reads = server.calls.length;
    dialog.selectedIds = [A1, A2];
    dialog.ngOnChanges({ selectedIds: new SimpleChange([A1, A2], dialog.selectedIds, false) });
    expect(server.calls.length).withContext('nothing read again').toBe(reads);
    expect(dialog.stateOf(byName('VIP Client'))).withContext('the tick survives').toBe('all');

    dialog.save();
    expect(server.labelNamesOf('accountId', A1)).toEqual(['VIP Client']);
    expect(server.labelNamesOf('accountId', A2)).toEqual(['VIP Client']);
  });

  it('reads the records again when the selection itself changes while open', () => {
    const vip = server.seedLabel('VIP Client');
    server.seedAssignment(vip.id, 'accountId', A3);
    open('account', [A1]);
    expect(dialog.stateOf(byName('VIP Client'))).toBe('none');
    dialog.selectedIds = [A3];
    dialog.ngOnChanges({ selectedIds: new SimpleChange([A1], [A3], false) });
    expect(dialog.stateOf(byName('VIP Client'))).toBe('all');
  });

  it('finds or makes a label named in the search box on the server, checked, and assigns it on Save', () => {
    server.seedLabel('Hot');
    open('lead', [A1]);
    dialog.searchQuery = 'Bundle';
    expect(dialog.showCreateOption).toBeTrue();
    dialog.createAndSelectLabel();
    expect(server.labels.map(l => l.name)).toEqual(['Hot', 'Bundle']);
    expect(dialog.stateOf(byName('Bundle'))).toBe('all');
    expect(dialog.searchQuery).toBe('');

    // One made elsewhere meanwhile, by the same name: the server's is used, not a second.
    server.seedLabel('Cold');
    dialog.searchQuery = 'cold';
    dialog.createAndSelectLabel();
    expect(server.labels.filter(l => l.name === 'Cold').length).toBe(1);

    dialog.save();
    expect(server.labelNamesOf('leadId', A1)).toEqual(['Bundle', 'Cold']);
  });

  it('says why a label was not made, in the server\'s words', () => {
    open('lead', [A1]);
    server.refusals['POST Labels'] = 'A label name is at most 100 characters.';
    dialog.searchQuery = 'Too long';
    dialog.createAndSelectLabel();
    expect(dialog.saveError).toBe('The label was not created: A label name is at most 100 characters.');
    expect(dialog.labels).toEqual([]);
  });

  it('stays open with the server\'s reason when nothing was saved, the ticks kept', () => {
    server.seedLabel('Hot');
    open('lead', [A1]);
    server.refusals['POST LabelAssignments'] = 'A converted lead is read-only.';
    const event = saved();
    dialog.toggle(byName('Hot'));
    dialog.save();

    expect(dialog.visible).toBeTrue();
    expect(dialog.saveError).toBe('A converted lead is read-only.');
    expect(dialog.stateOf(byName('Hot'))).toBe('all');
    expect(event()).toBeUndefined();
  });

  it('closes when only some changes were saved, and hands the page the reason for the rest', () => {
    server.seedLabel('Hot');
    open('lead', [A1, A2]);
    server.refusals['POST LabelAssignments'] = body => body.leadId === A2 ? 'A converted lead is read-only.' : null;
    const event = saved();
    dialog.toggle(byName('Hot'));
    dialog.save();

    expect(dialog.visible).toBeFalse();
    expect(server.labelNamesOf('leadId', A1)).toEqual(['Hot']);
    expect(event()!.added.map(l => l.name)).toEqual(['Hot']);
    expect(labelsSavedToast(event()!)).toEqual(jasmine.objectContaining({
      severity: 'warn', detail: 'Not every change was saved: A converted lead is read-only.',
    }));
  });
});
