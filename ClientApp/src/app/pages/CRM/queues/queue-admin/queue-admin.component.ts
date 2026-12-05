import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { finalize } from 'rxjs';

import { userDisplayName } from '../../shared/user-display.util';
import {
  AdminQueue, AssignmentRuleInput, AssignmentRuleRow, AssignmentRuleService, QUEUE_OBJECTS, QueueAdminService, QueueInput, QueueUser,
  RULE_FIELDS,
} from '../queue-admin.service';

/**
 * Queues setup at /crm/leads/queues: create, edit, deactivate and delete queues, choose which
 * record types each owns, and add or remove its members; and the lead assignment rules that route
 * new leads into them.
 */
@Component({
  selector: 'app-queue-admin',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ButtonModule, ConfirmDialogModule, DialogModule, DropdownModule, InputTextModule, ToastModule,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './queue-admin.component.html',
  styleUrls: ['../../quotes/quote-shared.scss', './queue-admin.component.scss'],
})
export class QueueAdminComponent implements OnInit {

  readonly objects = QUEUE_OBJECTS;

  /** Null until the server answers, and while it cannot be read (loadError says why). */
  queues: AdminQueue[] | null = null;
  loading = true;
  loadError = '';
  /** The queue a change is on its way to the server for: its buttons wait for the answer. */
  busyQueueId: string | null = null;
  users: QueueUser[] = [];
  private userNames = new Map<string, string>();

  showDialog = false;
  editingId: string | null = null;
  form: QueueInput = blankForm();
  formError = '';
  saving = false;

  /** The member being picked for each queue, by queue id. */
  pickedUser: Record<string, string | null> = {};

  constructor(
    private service: QueueAdminService,
    private messageService: MessageService,
    private confirmationService: ConfirmationService,
    private ruleService: AssignmentRuleService,
  ) { }

  ngOnInit(): void {
    this.load();
    this.loadRules();
    this.service.users().subscribe(users => {
      this.users = users;
      this.userNames = new Map(users.map(u => [u.id, u.name]));
    });
  }

  /** Reads every queue from the server; a failure says why and offers Try again, never an old copy. */
  load(): void {
    this.loading = true;
    this.loadError = '';
    this.service.list().pipe(finalize(() => { this.loading = false; })).subscribe({
      next: list => { this.queues = list; },
      error: (err: Error) => { this.queues = null; this.loadError = err.message; },
    });
  }

  memberName(userId: string): string {
    return this.userNames.get(userId) || userDisplayName(userId) || userId;
  }

  objectLabel(value: string): string {
    return this.objects.find(o => o.value === value)?.label ?? value;
  }

  /** The users not yet in a queue, for its "Add member" picker. */
  candidates(queue: AdminQueue): QueueUser[] {
    const taken = new Set(queue.members.map(m => m.userId));
    return this.users.filter(u => !taken.has(u.id));
  }

  // ── create / edit ──────────────────────────────────────────────────────

  openNew(): void {
    this.editingId = null;
    this.form = blankForm();
    this.formError = '';
    this.showDialog = true;
  }

  openEdit(queue: AdminQueue): void {
    this.editingId = queue.id;
    this.form = {
      name: queue.name, description: queue.description, isActive: queue.isActive,
      supportedObjects: [...queue.supportedObjects],
    };
    this.formError = '';
    this.showDialog = true;
  }

  isObjectChosen(value: string): boolean {
    return this.form.supportedObjects.includes(value);
  }

  toggleObject(value: string, on: boolean): void {
    const rest = this.form.supportedObjects.filter(v => v !== value);
    this.form.supportedObjects = on ? [...rest, value] : rest;
  }

  save(): void {
    if (this.saving) { return; }
    const name = this.form.name.trim();
    if (!name) { this.formError = 'Give the queue a name.'; return; }
    if (!this.form.supportedObjects.length) { this.formError = 'Choose at least one record type the queue owns.'; return; }
    const taken = (this.queues ?? []).some(q => q.id !== this.editingId && q.name.toLowerCase() === name.toLowerCase());
    if (taken) { this.formError = `A queue named "${name}" already exists.`; return; }

    this.saving = true;
    const request = this.editingId ? this.service.update(this.editingId, this.form) : this.service.create(this.form);
    request.subscribe({
      next: saved => {
        this.saving = false;
        this.showDialog = false;
        this.messageService.add({ severity: 'success', summary: this.editingId ? 'Queue saved' : 'Queue created', detail: saved.name });
        this.load();
      },
      error: (err: Error) => { this.saving = false; this.formError = err.message; },
    });
  }

  setActive(queue: AdminQueue, isActive: boolean): void {
    if (this.busyQueueId) { return; }
    this.busyQueueId = queue.id;
    this.service.update(queue.id, { ...queue, isActive }).pipe(finalize(() => { this.busyQueueId = null; })).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'info', summary: isActive ? 'Queue activated' : 'Queue deactivated',
          detail: isActive ? `${queue.name} can own records again.` : `${queue.name} no longer appears as an owner.`,
        });
        this.load();
      },
      error: (err: Error) => this.messageService.add({ severity: 'error', summary: 'Not saved', detail: err.message }),
    });
  }

  confirmDelete(queue: AdminQueue): void {
    this.confirmationService.confirm({
      header: 'Delete queue',
      message: `Delete "${queue.name}" and its ${queue.members.length} member${queue.members.length === 1 ? '' : 's'}? ` +
        'A queue that still owns leads cannot be deleted; deactivate it instead.',
      acceptLabel: 'Delete', rejectLabel: 'Cancel', acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.busyQueueId = queue.id;
        this.service.delete(queue.id).pipe(finalize(() => { this.busyQueueId = null; })).subscribe({
          next: () => {
            this.messageService.add({ severity: 'success', summary: 'Queue deleted', detail: queue.name });
            this.load();
          },
          error: (err: Error) => this.messageService.add({ severity: 'warn', summary: 'Not deleted', detail: err.message, life: 7000 }),
        });
      },
    });
  }

  // ── members ────────────────────────────────────────────────────────────

  addMember(queue: AdminQueue): void {
    const userId = this.pickedUser[queue.id];
    if (!userId || this.busyQueueId) { return; }
    this.busyQueueId = queue.id;
    this.service.addMember(queue.id, userId).pipe(finalize(() => { this.busyQueueId = null; })).subscribe({
      next: member => {
        queue.members = [...queue.members, member];
        this.pickedUser[queue.id] = null;
        this.messageService.add({ severity: 'success', summary: 'Member added', detail: this.memberName(userId) });
      },
      error: (err: Error) => this.messageService.add({ severity: 'error', summary: 'Not added', detail: err.message }),
    });
  }

  removeMember(queue: AdminQueue, memberId: string, userId: string): void {
    if (this.busyQueueId) { return; }
    this.busyQueueId = queue.id;
    this.service.removeMember(memberId).pipe(finalize(() => { this.busyQueueId = null; })).subscribe({
      next: () => {
        queue.members = queue.members.filter(m => m.id !== memberId);
        this.messageService.add({ severity: 'info', summary: 'Member removed', detail: this.memberName(userId) });
      },
      error: (err: Error) => this.messageService.add({ severity: 'error', summary: 'Not removed', detail: err.message }),
    });
  }

  // ── assignment rules ───────────────────────────────────────────────────

  readonly ruleFields: string[] = [...RULE_FIELDS];
  /** Null until the server answers, or when the gateway has no AssignmentRules route yet. */
  rules: AssignmentRuleRow[] | null = null;
  /** The read is on its way: until it answers, a null `rules` says nothing about the gateway. */
  rulesLoading = false;
  rulesError = '';
  showRuleDialog = false;
  editingRuleId: string | null = null;
  ruleForm: AssignmentRuleInput = blankRule();
  ruleFormError = '';
  savingRule = false;

  loadRules(): void {
    this.rulesLoading = true;
    this.ruleService.list().pipe(finalize(() => { this.rulesLoading = false; })).subscribe({
      next: list => { this.rules = list; this.rulesError = ''; },
      error: (err: Error) => { this.rules = null; this.rulesError = err.message; },
    });
  }

  /** The queues a rule can route leads to: active ones that own leads. */
  get leadQueues(): AdminQueue[] {
    return (this.queues ?? []).filter(q => q.isActive && (!q.supportedObjects.length || q.supportedObjects.includes('lead')));
  }

  queueName(rule: AssignmentRuleRow): string {
    return rule.targetQueueName || this.queues?.find(q => q.id === rule.targetQueueId)?.name || 'Unknown queue';
  }

  openNewRule(): void {
    this.editingRuleId = null;
    const last = this.rules?.reduce((max, r) => Math.max(max, r.priority), 0) ?? 0;
    this.ruleForm = { ...blankRule(), priority: last + 1 };
    this.ruleFormError = '';
    this.showRuleDialog = true;
  }

  openEditRule(rule: AssignmentRuleRow): void {
    this.editingRuleId = rule.id;
    this.ruleForm = {
      name: rule.name, fieldName: rule.fieldName, fieldValue: rule.fieldValue,
      targetQueueId: rule.targetQueueId, priority: rule.priority, isActive: rule.isActive,
    };
    this.ruleFormError = '';
    this.showRuleDialog = true;
  }

  saveRule(): void {
    if (this.savingRule) { return; }
    const f = this.ruleForm;
    if (!f.name.trim()) { this.ruleFormError = 'Give the rule a name.'; return; }
    if (!f.fieldValue.trim()) { this.ruleFormError = `Enter the ${f.fieldName} a lead must have.`; return; }
    if (!f.targetQueueId) { this.ruleFormError = 'Choose the queue the leads go to.'; return; }

    this.savingRule = true;
    const request = this.editingRuleId ? this.ruleService.update(this.editingRuleId, f) : this.ruleService.create(f);
    request.subscribe({
      next: () => {
        this.savingRule = false;
        this.showRuleDialog = false;
        this.messageService.add({ severity: 'success', summary: this.editingRuleId ? 'Rule saved' : 'Rule created', detail: f.name.trim() });
        this.loadRules();
      },
      error: (err: Error) => { this.savingRule = false; this.ruleFormError = err.message; },
    });
  }

  setRuleActive(rule: AssignmentRuleRow, isActive: boolean): void {
    this.ruleService.update(rule.id, { ...rule, isActive }).subscribe({
      next: () => this.loadRules(),
      error: (err: Error) => this.messageService.add({ severity: 'error', summary: 'Not saved', detail: err.message }),
    });
  }

  confirmDeleteRule(rule: AssignmentRuleRow): void {
    this.confirmationService.confirm({
      header: 'Delete rule',
      message: `Delete "${rule.name}"? New leads will no longer be routed by it; leads already routed stay in their queue.`,
      acceptLabel: 'Delete', rejectLabel: 'Cancel', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.ruleService.delete(rule.id).subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Rule deleted', detail: rule.name });
          this.loadRules();
        },
        error: (err: Error) => this.messageService.add({ severity: 'warn', summary: 'Not deleted', detail: err.message }),
      }),
    });
  }

  trackById(_: number, row: { id: string }): string {
    return row.id;
  }
}

function blankForm(): QueueInput {
  return { name: '', description: '', isActive: true, supportedObjects: ['lead'] };
}

function blankRule(): AssignmentRuleInput {
  return { name: '', fieldName: 'Industry', fieldValue: '', targetQueueId: '', priority: 1, isActive: true };
}
