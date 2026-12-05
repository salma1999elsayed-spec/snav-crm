import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { PickListModule } from 'primeng/picklist';

import { ColumnLayout, ListColumn } from '../list-columns';

/**
 * "Select Fields to Display": the columns a list shows, picked and ordered (drag, or the arrows on the right), for one
 * ColumnLayout. Changes stay in the dialog until Apply; Reset puts the page's default columns back. Locked columns
 * (the record's name) are always shown. The page saves the result into the selected list view with "Save view".
 */
@Component({
  selector: 'crm-column-picker',
  standalone: true,
  imports: [CommonModule, DialogModule, PickListModule, ButtonModule],
  template: `
    <p-dialog header="Select Fields to Display" [visible]="visible" (visibleChange)="close()" [modal]="true"
      [style]="{ width: '760px' }" [breakpoints]="{ '800px': '96vw' }" [draggable]="false" [resizable]="false"
      styleClass="sf-dialog crm-column-picker" (onShow)="open()">
      <p class="crm-column-picker__hint">
        Move fields between the lists and drag them into order.
        <ng-container *ngIf="lockedLabels">{{ lockedLabels }} always shows.</ng-container>
        Use <strong>Save view</strong> in the list view menu to keep the columns in a saved view.
      </p>
      <p-pickList [source]="available" [target]="chosen" sourceHeader="Available Fields" targetHeader="Visible Fields"
        [dragdrop]="true" [responsive]="true" [showSourceControls]="false" [showTargetControls]="true"
        [sourceStyle]="{ height: '300px' }" [targetStyle]="{ height: '300px' }" breakpoint="800px"
        filterBy="label" sourceFilterPlaceholder="Find a field" targetFilterPlaceholder="Find a field"
        data-test="column-picker-list">
        <ng-template let-field pTemplate="item">
          <div class="crm-column-picker__item" [attr.data-column]="field.key">
            <span>{{ field.label }}</span>
            <i *ngIf="field.locked" class="pi pi-lock" title="Always shown"></i>
          </div>
        </ng-template>
      </p-pickList>
      <p *ngIf="!chosen.length" class="crm-column-picker__warn" data-test="column-picker-empty">
        Choose at least one field, or Reset to show the default columns.
      </p>
      <ng-template pTemplate="footer">
        <div class="crm-column-picker__footer">
          <button pButton type="button" label="Reset to defaults" icon="pi pi-refresh"
            class="p-button-text p-button-secondary" (click)="reset()" data-test="column-picker-reset"></button>
          <span class="crm-column-picker__spacer"></span>
          <button pButton type="button" label="Cancel" class="p-button-outlined p-button-secondary"
            (click)="close()" data-test="column-picker-cancel"></button>
          <button pButton type="button" label="Apply" class="p-button-primary"
            (click)="apply()" data-test="column-picker-apply"></button>
        </div>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .crm-column-picker__hint { margin: 0 0 .75rem; color: var(--brand-text-secondary); font-size: 13px; }
    .crm-column-picker__warn { margin: .5rem 0 0; color: var(--brand-warning); font-size: 13px; }
    .crm-column-picker__item { display: flex; align-items: center; justify-content: space-between; gap: .5rem; font-size: 13px; padding: 2px 4px; }
    .crm-column-picker__item .pi-lock { color: var(--brand-gold-dark); font-size: 11px; }
    .crm-column-picker__footer { display: flex; align-items: center; gap: .5rem; width: 100%; }
    .crm-column-picker__spacer { flex: 1; }
  `],
})
export class ColumnPickerComponent {
  @Input({ required: true }) layout!: ColumnLayout;
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** The columns now shown, once Apply put them on the layout. */
  @Output() applied = new EventEmitter<string[]>();

  available: ListColumn[] = [];
  chosen: ListColumn[] = [];

  get lockedLabels(): string {
    return (this.layout?.all ?? []).filter(c => c.locked).map(c => c.label).join(', ');
  }

  /** Each opening starts from what the list shows now. */
  open(): void {
    this.available = [...this.layout.hidden];
    this.chosen = [...this.layout.visible];
  }

  reset(): void {
    const defaults = new Set(this.layout.defaultKeys);
    this.chosen = this.layout.defaultKeys.map(k => this.layout.all.find(c => c.key === k)!);
    this.available = this.layout.all.filter(c => !defaults.has(c.key));
  }

  apply(): void {
    // A locked column moved out comes back (ColumnLayout keeps it), and an empty choice means the defaults.
    this.layout.setVisible(this.chosen);
    this.applied.emit(this.layout.visible.map(c => c.key));
    this.close();
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
