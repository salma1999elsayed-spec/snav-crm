import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';

import { AssignLabelDialogComponent } from './assign-label-dialog.component';
import { CrmRecordLabelsComponent } from './record-labels.component';
import { LabelRecordType } from './label-api.service';
import { LabelServerStub } from './label-server.testing';

const A1 = '00000000-0000-4000-8000-00000000a001';
const L1 = '00000000-0000-4000-8000-00000000b001';

describe('A record page header\'s labels', () => {
  let server: LabelServerStub;
  let messages: MessageService;

  beforeEach(async () => {
    server = new LabelServerStub();
    messages = new MessageService();
    await TestBed.configureTestingModule({
      imports: [CrmRecordLabelsComponent],
      providers: [provideNoopAnimations(), { provide: HttpClient, useValue: server.http }, { provide: MessageService, useValue: messages }],
    }).compileComponents();
  });

  const render = (type: LabelRecordType, id: string, readOnly = false) => {
    const fixture = TestBed.createComponent(CrmRecordLabelsComponent);
    fixture.componentRef.setInput('recordType', type);
    fixture.componentRef.setInput('recordId', id);
    fixture.componentRef.setInput('readOnly', readOnly);
    fixture.detectChanges();
    // The header's own text: the pills, the button, or why they were not read (not the dialog's).
    const text = () => {
      fixture.detectChanges();
      const header = (fixture.nativeElement as HTMLElement).querySelector('.crm-record-labels');
      return (header?.textContent ?? '').replace(/\s+/g, ' ').trim();
    };
    return { fixture, text };
  };

  it("reads the record's labels from the server when the page opens", () => {
    const vip = server.seedLabel('VIP Client');
    server.seedAssignment(vip.id, 'accountId', A1);
    const { text } = render('account', A1);
    expect(text()).toBe('VIP Client Edit Labels');
    const page = server.calls.find(c => c.entity === 'LabelAssignments')!;
    expect(page.body.filters).toEqual({ AccountId: { value: A1, conOp: 3 } });
  });

  it('shows a loader while it reads, and the server\'s reason with Try again when the read fails', () => {
    server.failingReads.add('LabelAssignments');
    const { fixture, text } = render('contact', A1);
    expect(text()).toBe('Labels not loaded: LabelAssignments are not available right now. Try again');
    expect(fixture.nativeElement.querySelector('.crm-record-labels-edit')).toBeNull();

    server.failingReads.clear();
    (fixture.nativeElement.querySelector('.crm-record-labels-retry') as HTMLButtonElement).click();
    expect(text()).toBe('Assign Label');

    fixture.componentInstance.loading = true;
    fixture.componentInstance.labels = [];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.crm-label-loading')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.crm-record-labels-edit')).withContext('no button until they are read').toBeNull();
  });

  for (const missing of [['Labels'], ['LabelAssignments'], ['Labels', 'LabelAssignments']]) {
    it(`shows no labels and no error when the server has no ${missing.join(' / ')} endpoint (404)`, () => {
      missing.forEach(entity => server.missingEntities.add(entity));
      const toast = spyOn(messages, 'add');
      for (const type of ['contact', 'account', 'opportunity'] as const) {
        const { fixture, text } = render(type, A1);
        expect(text()).withContext(type).toBe('Assign Label');
        expect(fixture.nativeElement.querySelector('.crm-record-labels-error')).withContext(type).toBeNull();
        expect(fixture.componentInstance.error).toBe('');
        expect(fixture.componentInstance.labels).toEqual([]);
      }
      expect(toast).not.toHaveBeenCalled();
    });
  }

  it('opens Assign Label for this one record, and shows what the server holds after Save', () => {
    server.seedLabel('VIP Client');
    const { fixture, text } = render('opportunity', A1);
    expect(text()).toBe('Assign Label');
    const toast = spyOn(messages, 'add');

    (fixture.nativeElement.querySelector('.crm-record-labels-edit') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open).toBeTrue();
    expect(fixture.componentInstance.ids).toEqual([A1]);

    const dialog = fixture.debugElement.query(By.directive(AssignLabelDialogComponent)).componentInstance as AssignLabelDialogComponent;
    dialog.toggle(dialog.labels.find(l => l.name === 'VIP Client')!);
    dialog.save();
    expect(server.labelNamesOf('opportunityId', A1)).toEqual(['VIP Client']);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Labels updated on 1 record: added VIP Client.' }));
    expect(fixture.componentInstance.open).toBeFalse();
    expect(text()).toBe('VIP Client Edit Labels');
  });

  it('has no button on a record that may not change (a converted lead)', () => {
    const hot = server.seedLabel('Hot Lead');
    server.seedAssignment(hot.id, 'leadId', L1);
    const { fixture, text } = render('lead', L1, true);
    expect(text()).toBe('Hot Lead');
    expect(fixture.nativeElement.querySelector('.crm-record-labels-edit')).toBeNull();
  });
});
