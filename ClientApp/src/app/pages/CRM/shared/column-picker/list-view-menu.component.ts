import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { RadioButtonModule } from 'primeng/radiobutton';

import { ColumnLayout } from '../list-columns';
import { ListViewController } from '../list-view-controller';
import { SavedListView } from '../list-view.service';
import { ColumnPickerComponent } from './column-picker.component';

type NameDialogMode = 'new' | 'clone' | 'rename';

/**
 * A list page's "List View Controls" (the gear): New, Clone, Rename, Save Filters, Columns & Sort, Sharing Settings,
 * Select Fields to Display and Delete, with their dialogs, over a ListViewController and the page's ColumnLayout.
 * `builtInLabel` names the built-in view on screen when no saved view is selected. The page hears `saved` (a view
 * was created, cloned or renamed: show its name) and `deleted` (go back to the first built-in view).
 */
@Component({
  selector: 'crm-list-view-menu',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, InputTextModule, MenuModule, RadioButtonModule, ColumnPickerComponent],
  template: `
    <button type="button" class="crm-list-view-menu__btn" title="List View Controls" aria-haspopup="menu"
      (click)="$event.stopPropagation(); menu.toggle($event)" data-test="list-view-controls">
      <i class="pi pi-cog"></i>
    </button>
    <p-menu #menu [model]="items" [popup]="true" appendTo="body" styleClass="sf-row-menu"></p-menu>

    <p-dialog [header]="nameHeader" [(visible)]="nameOpen" [modal]="true" [style]="{ width: '440px' }"
      [breakpoints]="{ '520px': '96vw' }" [draggable]="false" [resizable]="false" styleClass="sf-dialog">
      <div class="crm-list-view-menu__field">
        <label for="crm-list-view-name">List Name</label>
        <input pInputText id="crm-list-view-name" [(ngModel)]="name" maxlength="100" (keyup.enter)="saveName()"
          data-test="list-view-name" />
      </div>
      <div class="crm-list-view-menu__field" *ngIf="mode !== 'rename'">
        <span class="crm-list-view-menu__label">Who sees this list view?</span>
        <div class="crm-list-view-menu__radio">
          <p-radioButton name="crm-lv-new-visibility" value="only-me" [(ngModel)]="visibility" inputId="crm-lv-only-me"></p-radioButton>
          <label for="crm-lv-only-me">Only I can see this list view</label>
        </div>
        <div class="crm-list-view-menu__radio">
          <p-radioButton name="crm-lv-new-visibility" value="all-users" [(ngModel)]="visibility" inputId="crm-lv-all"></p-radioButton>
          <label for="crm-lv-all">All users can see this list view</label>
        </div>
        <small>It keeps the filters, columns and sort on screen now.</small>
      </div>
      <ng-template pTemplate="footer">
        <button pButton type="button" label="Cancel" class="p-button-outlined p-button-secondary" (click)="nameOpen = false"></button>
        <button pButton type="button" label="Save" class="p-button-primary" (click)="saveName()"
          [disabled]="views.saving || !name.trim()" [loading]="views.saving" data-test="list-view-save"></button>
      </ng-template>
    </p-dialog>

    <p-dialog header="Sharing Settings" [(visible)]="sharingOpen" [modal]="true" [style]="{ width: '440px' }"
      [breakpoints]="{ '520px': '96vw' }" [draggable]="false" [resizable]="false" styleClass="sf-dialog">
      <div class="crm-list-view-menu__radio">
        <p-radioButton name="crm-lv-sharing" value="private" [(ngModel)]="sharing" inputId="crm-lv-private"></p-radioButton>
        <label for="crm-lv-private">Only I can see this list view</label>
      </div>
      <div class="crm-list-view-menu__radio">
        <p-radioButton name="crm-lv-sharing" value="public" [(ngModel)]="sharing" inputId="crm-lv-public"></p-radioButton>
        <label for="crm-lv-public">All users can see this list view</label>
      </div>
      <ng-template pTemplate="footer">
        <button pButton type="button" label="Cancel" class="p-button-outlined p-button-secondary" (click)="sharingOpen = false"></button>
        <button pButton type="button" label="Save" class="p-button-primary" (click)="saveSharing()"
          [disabled]="views.saving" [loading]="views.saving"></button>
      </ng-template>
    </p-dialog>

    <crm-column-picker [layout]="columns" [(visible)]="pickerOpen" (applied)="views.columnsChanged()"></crm-column-picker>
  `,
  styles: [`
    :host { display: inline-flex; }
    .crm-list-view-menu__btn {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
      border: 1px solid var(--brand-border); border-radius: 6px; background: var(--brand-surface);
      color: var(--brand-text-secondary); cursor: pointer;
    }
    .crm-list-view-menu__btn:hover { background: var(--brand-surface-hover); color: var(--brand-primary); }
    .crm-list-view-menu__btn:focus-visible { outline: 2px solid var(--brand-focus-ring); outline-offset: 1px; }
    .crm-list-view-menu__field { display: flex; flex-direction: column; gap: .4rem; margin-bottom: 1rem; }
    .crm-list-view-menu__field label, .crm-list-view-menu__label { font-size: 13px; font-weight: 600; color: var(--brand-text); }
    .crm-list-view-menu__field small { color: var(--brand-text-muted); font-size: 12px; }
    .crm-list-view-menu__radio { display: flex; align-items: center; gap: .5rem; margin: .25rem 0; font-size: 13px; }
  `],
})
export class ListViewMenuComponent {
  @Input({ required: true }) views!: ListViewController;
  @Input({ required: true }) columns!: ColumnLayout;
  /** The built-in view on screen when no saved view is selected. */
  @Input() builtInLabel = '';
  @Output() saved = new EventEmitter<SavedListView>();
  @Output() deleted = new EventEmitter<void>();
  @ViewChild('menu') menu?: Menu;

  readonly items: MenuItem[] = [
    { label: 'New', icon: 'pi pi-plus', command: () => this.openName('new') },
    { label: 'Clone', icon: 'pi pi-copy', command: () => this.openName('clone') },
    { label: 'Rename', icon: 'pi pi-pencil', command: () => this.openName('rename') },
    { label: 'Save Filters, Columns & Sort', icon: 'pi pi-save', command: () => this.views.saveFilters() },
    { label: 'Sharing Settings', icon: 'pi pi-share-alt', command: () => this.openSharing() },
    { label: 'Select Fields to Display', icon: 'pi pi-list', command: () => { this.pickerOpen = true; } },
    { separator: true },
    { label: 'Delete', icon: 'pi pi-trash', command: () => this.views.delete(this.currentLabel, () => this.deleted.emit()) },
  ];

  mode: NameDialogMode = 'new';
  nameOpen = false;
  sharingOpen = false;
  pickerOpen = false;
  name = '';
  visibility = 'only-me';
  sharing = 'private';

  get currentLabel(): string {
    return this.views.selected?.name ?? this.builtInLabel;
  }

  get nameHeader(): string {
    return this.mode === 'rename' ? 'Rename List View' : this.mode === 'clone' ? 'Clone List View' : 'New List View';
  }

  openName(mode: NameDialogMode): void {
    if (mode === 'rename' && !this.views.canRename(this.builtInLabel)) { return; }
    this.mode = mode;
    this.name = mode === 'rename' ? this.currentLabel : mode === 'clone' ? `Copy of ${this.currentLabel}` : '';
    this.visibility = 'only-me';
    this.nameOpen = true;
  }

  saveName(): void {
    if (!this.name.trim()) { return; }
    this.views.save(this.mode === 'rename', this.name, this.visibility, view => {
      this.nameOpen = false;
      this.saved.emit(view);
    });
  }

  openSharing(): void {
    const value = this.views.sharingValue();
    if (value === null) { return; }
    this.sharing = value;
    this.sharingOpen = true;
  }

  saveSharing(): void {
    this.views.setVisibility(this.sharing, () => { this.sharingOpen = false; });
  }
}
