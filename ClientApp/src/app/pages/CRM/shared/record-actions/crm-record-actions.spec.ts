import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, of, throwError } from 'rxjs';
import { crmRowMenu } from './crm-record-actions';
import { CrmBulkActionsComponent } from './crm-bulk-actions.component';
import { BulkStatusOutcome, CrmBulkStatusDialogComponent } from './crm-bulk-status-dialog.component';

describe('CRM record actions', () => {
  describe('crmRowMenu', () => {
    it('puts the standard actions in one order, the module\'s own after a separator, and Delete last on its own', () => {
      const run = () => undefined;
      const items = crmRowMenu({
        records: 'leads', view: run,
        delete: { run }, changeStatus: { run }, edit: { run }, changeOwner: { run },
        more: [{ label: 'Convert' }],
      });
      expect(items.map(i => i.separator ? '—' : i.label))
        .toEqual(['View Details', 'Edit', 'Change Owner', 'Change Status', '—', 'Convert', '—', 'Delete']);
      expect(items[items.length - 1].styleClass).toBe('crm-menu-danger');
    });

    it('puts no separator before Delete when nothing comes before it', () => {
      const items = crmRowMenu({ records: 'contracts', delete: { run: () => undefined } });
      expect(items.map(i => i.separator ? '—' : i.label)).toEqual(['Delete']);
    });

    it('leaves out what a module does not have, and closes what is not allowed with the reason', () => {
      const run = jasmine.createSpy('run');
      const items = crmRowMenu({
        records: 'opportunities',
        edit: { run, allowed: false },
        changeStatus: { run, label: 'Change Stage', allowed: false, hint: 'A closed deal is reopened from the deal.' },
        delete: { run, allowed: false },
      });
      expect(items.map(i => i.separator ? '—' : i.label)).toEqual(['Edit', 'Change Stage', '—', 'Delete']);
      const actions = items.filter(i => !i.separator);
      expect(actions.every(i => i.disabled)).toBeTrue();
      expect(actions[0].title).toBe('You do not have permission to edit opportunities.');
      expect(actions[1].title).toBe('A closed deal is reopened from the deal.');
      expect(actions[2].title).toBe('You do not have permission to delete opportunities.');
      actions.forEach(i => i.command!({} as any));
      expect(run).not.toHaveBeenCalled();
    });
  });

  describe('crm-bulk-actions', () => {
    @Component({
      standalone: true,
      imports: [CrmBulkActionsComponent],
      template: `
        <crm-bulk-actions records="leads" [selectedCount]="count" [canDelete]="canDelete" [statusLabel]="statusLabel"
          (changeOwner)="owner = owner + 1">
          <button class="extra">Import</button>
        </crm-bulk-actions>`,
    })
    class HostComponent {
      count = 0;
      canDelete = true;
      statusLabel: string | null = 'Change Status';
      owner = 0;
    }

    const render = (init: Partial<HostComponent> = {}) => {
      TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideNoopAnimations()] });
      const fixture = TestBed.createComponent(HostComponent);
      Object.assign(fixture.componentInstance, init);
      fixture.detectChanges();
      return fixture;
    };
    const buttons = (el: HTMLElement) => Array.from(el.querySelectorAll('button')).map(b => b.textContent!.trim());

    it('reads New | Change Owner | Change Status | Delete, then the module\'s own', () => {
      const fixture = render();
      expect(buttons(fixture.nativeElement)).toEqual(['New', 'Change Owner', 'Change Status', 'Delete', 'Import']);
    });

    it('keeps the bulk actions closed until a row is selected, and Delete without the permission', () => {
      const fixture = render();
      const button = (name: string) => fixture.nativeElement.querySelector(`[data-test="bulk-${name}"]`) as HTMLButtonElement;
      expect([button('change-owner').disabled, button('change-status').disabled, button('delete').disabled]).toEqual([true, true, true]);
      expect(fixture.debugElement.children[0].componentInstance.hint(true, 'edit')).toBe('Select one or more leads first.');

      fixture.componentInstance.count = 2;
      fixture.componentInstance.canDelete = false;
      fixture.detectChanges();
      expect([button('change-owner').disabled, button('change-status').disabled, button('delete').disabled]).toEqual([false, false, true]);
      expect(fixture.nativeElement.querySelector('[data-test="bulk-count"]').textContent).toContain('2 selected');
      button('change-owner').click();
      expect(fixture.componentInstance.owner).toBe(1);
    });

    it('has no Change Status for records without a status', () => {
      const fixture = render({ statusLabel: null });
      expect(buttons(fixture.nativeElement)).toEqual(['New', 'Change Owner', 'Delete', 'Import']);
    });
  });

  describe('crm-bulk-status-dialog', () => {
    const setup = (apply: (id: string, status: string, reason: string | null) => Observable<unknown>) => {
      TestBed.configureTestingModule({ imports: [CrmBulkStatusDialogComponent], providers: [provideNoopAnimations()] });
      const dialog = TestBed.createComponent(CrmBulkStatusDialogComponent).componentInstance;
      dialog.ids = ['a', 'b', 'c'];
      dialog.names = { a: 'Alpha', b: 'Beta', c: 'Gamma' };
      dialog.options = [{ label: 'Working', value: 'Working' }, { label: 'Unqualified', value: 'Unqualified', needsReason: true }];
      dialog.apply = apply;
      return dialog;
    };

    it('changes each record in turn, goes on past a refused one, and says which and why', () => {
      const calls: string[] = [];
      const dialog = setup((id, status) => {
        calls.push(`${id}:${status}`);
        return id === 'b' ? throwError(() => ({ error: { title: 'Owner only.' } })) : of(true);
      });
      let outcome!: BulkStatusOutcome;
      dialog.done.subscribe(o => outcome = o);
      dialog.status = 'Working';
      dialog.save();

      expect(calls).toEqual(['a:Working', 'b:Working', 'c:Working']);
      expect(outcome.saved).toEqual(['a', 'c']);
      expect(outcome.failed).toEqual([{ id: 'b', name: 'Beta', message: 'Owner only.' }]);
      expect(dialog.outcome).toBe(outcome);
    });

    it('asks for the reason a status needs before saving, and sends it with each', () => {
      const apply = jasmine.createSpy('apply').and.returnValue(of(true));
      const dialog = setup(apply);
      const closed = jasmine.createSpy('closed');
      dialog.visibleChange.subscribe(closed);
      dialog.status = 'Unqualified';
      expect(dialog.canSave).toBeFalse();
      dialog.reason = '  No budget ';
      expect(dialog.canSave).toBeTrue();
      dialog.save();
      expect(apply.calls.allArgs()).toEqual([['a', 'Unqualified', 'No budget'], ['b', 'Unqualified', 'No budget'], ['c', 'Unqualified', 'No budget']]);
      expect(closed).toHaveBeenCalledWith(false);
    });
  });
});
