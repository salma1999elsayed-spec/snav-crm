import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';

import { CrmRole, RoleService, RoleTreeRow, roleTree } from '../role.service';

/**
 * Sets up the role hierarchy: each role and the one it reports to. Roles cannot be renamed or
 * moved on the server, so a change is a new role; a role still held by users, or with roles under
 * it, cannot be deleted.
 */
@Component({
  selector: 'app-roles-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, InputTextModule],
  template: `
    <p-dialog header="Role Hierarchy" [visible]="visible" (visibleChange)="visibleChange.emit($event)" (onShow)="load()"
      [modal]="true" [style]="{ width: 'min(520px, calc(100vw - 32px))' }" [draggable]="false" appendTo="body">
      <p class="hint">
        Users see the records of everyone in the roles below theirs, and can approve the discounts those users request.
      </p>

      <div *ngIf="roles === null && !unreachable && !error" class="hint" data-test="roles-loading">
        <i class="pi pi-spin pi-spinner"></i> Loading the roles...
      </div>
      <div *ngIf="unreachable && !error" class="hint" data-test="roles-unreachable">Roles are kept on the CRM server, which this gateway cannot reach yet.</div>
      <div *ngIf="error" class="error">{{ error }}</div>
      <div *ngIf="roles && !tree.length" class="hint">No role yet. Start with the top one, such as CEO.</div>

      <div class="tree" *ngIf="tree.length">
        <div class="row" *ngFor="let r of tree" [style.padding-left.px]="8 + r.depth * 20">
          <i class="pi" [ngClass]="r.depth ? 'pi-angle-right' : 'pi-sitemap'"></i>
          <span class="name">{{ r.name }}</span>
          <button type="button" class="remove" [attr.aria-label]="'Delete ' + r.name" title="Delete role" (click)="remove(r)">
            <i class="pi pi-trash"></i>
          </button>
        </div>
      </div>

      <div class="add" *ngIf="roles !== null">
        <input pInputText [(ngModel)]="newName" maxlength="100" placeholder="New role, e.g. Sales Manager" class="name-input">
        <p-dropdown [options]="parentOptions" [(ngModel)]="newParentId" optionLabel="label" optionValue="value"
          placeholder="Reports to (top)" [showClear]="true" styleClass="parent" appendTo="body"></p-dropdown>
        <button pButton type="button" icon="pi pi-plus" label="Add" class="p-button-sm" [disabled]="!newName.trim() || saving"
          (click)="add()"></button>
      </div>
    </p-dialog>
  `,
  styles: [`
    .hint { font-size: 12px; color: var(--brand-text-muted); margin: 0 0 12px; }
    .error { font-size: 12px; color: var(--brand-danger); margin-bottom: 12px; }
    .tree { border: 1px solid var(--brand-border); border-radius: 6px; max-height: 320px; overflow-y: auto; margin-bottom: 12px; }
    .row { display: flex; align-items: center; gap: 8px; padding: 8px; border-bottom: 1px solid var(--brand-surface-subtle); font-size: 13px; }
    .row:last-child { border-bottom: 0; }
    .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .remove { border: 0; background: transparent; color: var(--brand-text-disabled); cursor: pointer; padding: 2px 6px; border-radius: 4px; }
    .remove:hover { color: var(--brand-danger); background: var(--brand-danger-tint); }
    .add { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .name-input { flex: 1 1 180px; min-width: 0; }
    :host ::ng-deep .parent { flex: 1 1 160px; min-width: 0; }
  `],
})
export class RolesDialogComponent {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** The roles once loaded or changed, for pages that offer them. */
  @Output() rolesChange = new EventEmitter<CrmRole[]>();

  roles: CrmRole[] | null = null;
  /** The gateway answered that it has no Roles route; until it answers, null `roles` only means they are being read. */
  unreachable = false;
  tree: RoleTreeRow[] = [];
  error = '';
  newName = '';
  newParentId: string | null = null;
  saving = false;

  constructor(private service: RoleService, private messageService: MessageService) { }

  get parentOptions(): { label: string; value: string }[] {
    return this.tree.map(r => ({ label: `${'— '.repeat(r.depth)}${r.name}`, value: r.id }));
  }

  load(): void {
    this.unreachable = false;
    this.service.list().subscribe({
      next: roles => this.setRoles(roles),
      error: (err: Error) => { this.error = err.message; },
    });
  }

  add(): void {
    const name = this.newName.trim();
    if (!name || this.saving) { return; }
    if (this.roles?.some(r => r.name.toLowerCase() === name.toLowerCase())) {
      this.error = `A role named "${name}" already exists.`;
      return;
    }
    this.saving = true;
    this.service.create(name, this.newParentId).subscribe({
      next: () => {
        this.saving = false;
        this.newName = '';
        this.error = '';
        this.messageService.add({ severity: 'success', summary: 'Role added', detail: name });
        this.load();
      },
      error: (err: Error) => { this.saving = false; this.error = err.message; },
    });
  }

  remove(role: CrmRole): void {
    this.service.delete(role.id).subscribe({
      next: () => {
        this.error = '';
        this.messageService.add({ severity: 'info', summary: 'Role deleted', detail: role.name });
        this.load();
      },
      error: (err: Error) => { this.error = err.message; },
    });
  }

  private setRoles(roles: CrmRole[] | null): void {
    this.roles = roles;
    this.unreachable = roles === null;
    this.tree = roleTree(roles ?? []);
    this.error = '';
    if (roles) { this.rolesChange.emit(roles); }
  }
}
