import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, Subscription, catchError, forkJoin, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import {
    ACTION_LABELS, ActionConfig, NO_VALUE_OPERATORS, OPERATORS, OPERATOR_LABELS, TRIGGER_LABELS, WORKFLOW_FIELDS, WORKFLOW_RULES,
    WORKFLOW_TRIGGERS, WorkflowAction, WorkflowAssignee, WorkflowCondition, WorkflowLog, WorkflowRule, WorkflowRuleBody, WorkflowRunStatus,
    WorkflowTrigger, WorkflowsService, actionsFor, workflowErrorMessage,
} from './workflows.service';

export interface ConditionForm { field: string; operator: string; value: string }

/** What the create / edit dialog holds: every action's fields (only the chosen action's are sent). */
export interface RuleForm {
    name: string;
    isEnabled: boolean;
    trigger: WorkflowTrigger;
    action: WorkflowAction;
    conditions: ConditionForm[];
    executionOrder: string;
    assignMode: 'RoundRobin' | 'Specific';
    assignUserId: string;
    assignUserIds: string[];
    onlyIfUnassigned: boolean;
    taskSubject: string;
    taskDueIn: string;
    taskDueUnit: 'Hours' | 'Days';
    taskAssignTo: 'RecordOwner' | 'Specific';
    taskUserId: string;
    replyText: string;
    replyCooldown: string;
}

export type RuleFormErrors = Partial<Record<'name' | 'conditions' | 'executionOrder' | 'assignUserId' | 'taskSubject' | 'taskDueIn'
    | 'taskUserId' | 'replyText' | 'replyCooldown', string>>;

export const emptyRuleForm = (trigger: WorkflowTrigger = 'LeadCreated'): RuleForm => ({
    name: '', isEnabled: true, trigger, action: 'AssignOwner', conditions: [], executionOrder: '',
    assignMode: 'RoundRobin', assignUserId: '', assignUserIds: [], onlyIfUnassigned: true,
    taskSubject: '', taskDueIn: '1', taskDueUnit: 'Days', taskAssignTo: 'RecordOwner', taskUserId: '',
    replyText: '', replyCooldown: String(WORKFLOW_RULES.defaultCooldownMinutes),
});

const str = (v: unknown): string => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v));

/** The dialog's fields for an existing rule. */
export function ruleToForm(rule: WorkflowRule): RuleForm {
    const c = rule.actionConfig ?? {};
    const form = emptyRuleForm(rule.trigger);
    form.name = rule.name;
    form.isEnabled = rule.isEnabled;
    form.action = rule.action;
    form.executionOrder = String(rule.executionOrder);
    form.conditions = rule.conditions.map(x => ({ field: x.field, operator: x.operator, value: x.value ?? '' }));
    if (rule.action === 'AssignOwner') {
        form.assignMode = c['mode'] === 'Specific' ? 'Specific' : 'RoundRobin';
        form.assignUserId = str(c['userId']);
        form.assignUserIds = Array.isArray(c['userIds']) ? (c['userIds'] as string[]) : [];
        form.onlyIfUnassigned = c['onlyIfUnassigned'] !== false;
    } else if (rule.action === 'CreateFollowUpTask') {
        form.taskSubject = str(c['subject']);
        form.taskDueIn = str(c['dueIn'] ?? 1);
        form.taskDueUnit = c['dueUnit'] === 'Hours' ? 'Hours' : 'Days';
        form.taskAssignTo = c['assignTo'] === 'Specific' ? 'Specific' : 'RecordOwner';
        form.taskUserId = str(c['userId']);
    } else {
        form.replyText = str(c['text']);
        form.replyCooldown = str(c['cooldownMinutes'] ?? WORKFLOW_RULES.defaultCooldownMinutes);
    }
    return form;
}

const wholeNumber = (text: string, min: number, max: number): number | null => {
    const t = text.trim();
    if (!/^\d+$/.test(t)) { return null; }
    const n = Number(t);
    return n >= min && n <= max ? n : null;
};

/** Why the form cannot be saved, by field (none: it can), as the API would refuse it. */
export function ruleFormErrors(form: RuleForm): RuleFormErrors {
    const errors: RuleFormErrors = {};
    const name = form.name.trim();
    if (!name) { errors.name = 'Name is required.'; } else if (name.length > WORKFLOW_RULES.nameMaxLength) {
        errors.name = `At most ${WORKFLOW_RULES.nameMaxLength} characters.`;
    }
    const fields = WORKFLOW_FIELDS[form.trigger];
    if (form.conditions.length > WORKFLOW_RULES.maxConditions) {
        errors.conditions = `At most ${WORKFLOW_RULES.maxConditions} conditions.`;
    } else {
        for (const c of form.conditions) {
            const field = fields.find(f => f.field === c.field);
            if (!field || !OPERATORS[field.kind].includes(c.operator)) { errors.conditions = 'Choose a field and a test for every condition.'; break; }
            if (NO_VALUE_OPERATORS.has(c.operator)) { continue; }
            const value = c.value.trim();
            if (!value || value.length > WORKFLOW_RULES.conditionValueMaxLength) {
                errors.conditions = `Every condition needs a value (at most ${WORKFLOW_RULES.conditionValueMaxLength} characters).`; break;
            }
            if (field.kind === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) { errors.conditions = `${field.label} is compared with a number.`; break; }
        }
    }
    if (form.executionOrder.trim() && wholeNumber(form.executionOrder, 0, 100000) === null) {
        errors.executionOrder = 'A whole number from 0 to 100000 (empty: after the others).';
    }
    if (form.action === 'AssignOwner' && form.assignMode === 'Specific' && !form.assignUserId) {
        errors.assignUserId = 'Choose the user to assign.';
    }
    if (form.action === 'CreateFollowUpTask') {
        const subject = form.taskSubject.trim();
        if (!subject || subject.length > WORKFLOW_RULES.taskSubjectMaxLength) {
            errors.taskSubject = `The task needs a subject (at most ${WORKFLOW_RULES.taskSubjectMaxLength} characters).`;
        }
        const max = form.taskDueUnit === 'Hours' ? WORKFLOW_RULES.maxDueHours : WORKFLOW_RULES.maxDueDays;
        if (wholeNumber(form.taskDueIn, 0, max) === null) { errors.taskDueIn = `A whole number from 0 to ${max}.`; }
        if (form.taskAssignTo === 'Specific' && !form.taskUserId) { errors.taskUserId = 'Choose the user the task is for.'; }
    }
    if (form.action === 'SendAutoReply') {
        const text = form.replyText.trim();
        if (!text || text.length > WORKFLOW_RULES.autoReplyMaxLength) {
            errors.replyText = `The reply needs text (at most ${WORKFLOW_RULES.autoReplyMaxLength} characters).`;
        }
        if (wholeNumber(form.replyCooldown, 1, WORKFLOW_RULES.maxCooldownMinutes) === null) {
            errors.replyCooldown = `Minutes from 1 to ${WORKFLOW_RULES.maxCooldownMinutes} (7 days).`;
        }
    }
    return errors;
}

/** The chosen action's configuration, as the API takes it. */
export function actionConfigOf(form: RuleForm): ActionConfig {
    switch (form.action) {
        case 'AssignOwner':
            return form.assignMode === 'Specific'
                ? { mode: 'Specific', userId: form.assignUserId, onlyIfUnassigned: form.onlyIfUnassigned }
                : { mode: 'RoundRobin', userIds: [...form.assignUserIds], onlyIfUnassigned: form.onlyIfUnassigned };
        case 'CreateFollowUpTask':
            return {
                subject: form.taskSubject.trim(), dueIn: Number(form.taskDueIn.trim()), dueUnit: form.taskDueUnit, assignTo: form.taskAssignTo,
                ...(form.taskAssignTo === 'Specific' ? { userId: form.taskUserId } : {}),
            };
        default:
            return { text: form.replyText.trim(), cooldownMinutes: Number(form.replyCooldown.trim()) };
    }
}

/** The POST / PUT body: the whole rule (the API checks trigger, conditions and configuration together). */
export function ruleBody(form: RuleForm): WorkflowRuleBody {
    const body: WorkflowRuleBody = {
        name: form.name.trim(), isEnabled: form.isEnabled, trigger: form.trigger, action: form.action,
        conditions: form.conditions.map(c => NO_VALUE_OPERATORS.has(c.operator)
            ? { field: c.field, operator: c.operator }
            : { field: c.field, operator: c.operator, value: c.value.trim() }),
        actionConfig: actionConfigOf(form),
    };
    if (form.executionOrder.trim()) { body.executionOrder = Number(form.executionOrder.trim()); }
    return body;
}

/** "Company contains wf1", "New conversation is yes". */
export function conditionText(trigger: WorkflowTrigger, c: WorkflowCondition): string {
    const label = WORKFLOW_FIELDS[trigger].find(f => f.field === c.field)?.label ?? c.field;
    const op = OPERATOR_LABELS[c.operator] ?? c.operator;
    return NO_VALUE_OPERATORS.has(c.operator) ? `${label} ${op}` : `${label} ${op} "${c.value ?? ''}"`;
}

/** One line on what the rule does, with user names where known. */
export function actionText(rule: WorkflowRule, nameOf: (id: string) => string): string {
    const c = rule.actionConfig ?? {};
    switch (rule.action) {
        case 'AssignOwner': {
            const unassigned = rule.trigger === 'InboundMessageReceived' && c['onlyIfUnassigned'] !== false ? ' (if unassigned)' : '';
            if (c['mode'] === 'Specific') { return `Assign to ${nameOf(str(c['userId']))}${unassigned}`; }
            const ids = Array.isArray(c['userIds']) ? c['userIds'] as string[] : [];
            return `Round robin among ${ids.length ? ids.map(nameOf).join(', ') : 'all active staff'}${unassigned}`;
        }
        case 'CreateFollowUpTask': {
            const unit = c['dueUnit'] === 'Hours' ? 'hour' : 'day';
            const n = Number(c['dueIn'] ?? 0);
            const who = c['assignTo'] === 'Specific' ? nameOf(str(c['userId'])) : 'the owner';
            return `Task "${str(c['subject'])}" due in ${n} ${unit}${n === 1 ? '' : 's'}, for ${who}`;
        }
        default: {
            const minutes = Number(c['cooldownMinutes'] ?? WORKFLOW_RULES.defaultCooldownMinutes);
            return `Reply "${str(c['text'])}" (at most once per ${minutes} min per conversation)`;
        }
    }
}

/** Where a run's record opens. */
export function recordLink(log: WorkflowLog): { path: string; query: Record<string, string> | null } {
    return log.entityType === 'Lead'
        ? { path: `/crm/leads/detail/${log.entityId}`, query: null }
        : { path: '/crm/conversations', query: { id: log.entityId } };
}

const RUN_SEVERITY: Record<WorkflowRunStatus, 'success' | 'warning' | 'danger'> = { Succeeded: 'success', Skipped: 'warning', Failed: 'danger' };

interface Option { value: string; label: string }
interface Status { severity: 'success' | 'info' | 'warn' | 'error'; text: string }

/**
 * /crm/settings/workflows: the workspace's automation rules (when a lead is created or a customer message arrives,
 * assign an owner, create a follow-up task or send an automated reply) and their recent runs. Admins create, edit,
 * enable / disable and delete rules; managers see them read-only (the API's `canEdit`); others see the API's refusal.
 */
@Component({
    selector: 'app-workflows',
    standalone: true,
    imports: [NgIf, NgFor, DatePipe, FormsModule, RouterLink, ButtonModule, CheckboxModule, DialogModule, DropdownModule, InputSwitchModule,
        InputTextModule, InputTextareaModule, MessageModule, MultiSelectModule, TableModule, TagModule, TooltipModule],
    template: `
        <div class="wf">
          <div class="wf-title">
            <div>
              <h1>Workflows</h1>
              <p class="wf-muted wf-hint">Rules that run when a lead is created or a customer message arrives: assign an owner, create a
                follow-up task, or send an automated reply. Rules of one trigger run in order; every condition must match.</p>
            </div>
            <p-button *ngIf="canEdit" label="New rule" icon="pi pi-plus" (onClick)="openCreate()" [disabled]="loading || !!loadError"
              data-test="new"></p-button>
          </div>

          <div aria-live="polite">
            <p-message *ngIf="status" [severity]="status.severity" [text]="status.text" data-test="status"></p-message>
          </div>
          <p-message *ngIf="loadError" severity="error" [text]="loadError" data-test="load-error"></p-message>
          <p-message *ngIf="!loading && !loadError && !canEdit" severity="info" data-test="read-only"
            text="You can see the rules and their runs. Only workspace administrators can change them."></p-message>

          <ng-container *ngIf="!loadError">
          <p-table [value]="rules" [loading]="loading" dataKey="id" [tableStyle]="{ 'min-width': '56rem' }" data-test="rules">
            <ng-template pTemplate="header">
              <tr><th>Rule</th><th>When</th><th>Does</th><th>Order</th><th>Last run</th><th>On</th><th class="wf-actions"></th></tr>
            </ng-template>
            <ng-template pTemplate="body" let-rule>
              <tr data-test="rule-row" [class.wf-off]="!rule.isEnabled">
                <td><div class="wf-name" data-test="name">{{ rule.name }}</div></td>
                <td>
                  <div data-test="trigger">{{ triggerLabels[rule.trigger] || rule.trigger }}</div>
                  <small *ngFor="let c of rule.conditions" class="wf-muted wf-block" data-test="condition">{{ conditionText(rule.trigger, c) }}</small>
                  <small *ngIf="!rule.conditions.length" class="wf-muted wf-block" data-test="condition">Always</small>
                </td>
                <td data-test="action">{{ actionText(rule) }}</td>
                <td data-test="order">{{ rule.executionOrder }}</td>
                <td data-test="last-run">
                  <ng-container *ngIf="rule.lastRunAt; else never">
                    <p-tag [value]="rule.lastRunStatus" [severity]="runSeverity(rule.lastRunStatus)"></p-tag>
                    <small class="wf-muted wf-block">{{ rule.lastRunAt | date: 'short' }}</small>
                  </ng-container>
                  <ng-template #never><span class="wf-muted">Never</span></ng-template>
                </td>
                <td>
                  <p-inputSwitch [ngModel]="rule.isEnabled" (onChange)="toggle(rule, $event.checked)" [disabled]="!canEdit || busy"
                    [attr.aria-label]="(rule.isEnabled ? 'Disable ' : 'Enable ') + rule.name" data-test="toggle"></p-inputSwitch>
                </td>
                <td class="wf-actions">
                  <p-button icon="pi pi-history" [text]="true" [rounded]="true" (onClick)="showRuns(rule)" pTooltip="Show its runs"
                    [attr.aria-label]="'Show the runs of ' + rule.name" data-test="runs"></p-button>
                  <ng-container *ngIf="canEdit">
                    <p-button icon="pi pi-pencil" [text]="true" [rounded]="true" [disabled]="busy" (onClick)="openEdit(rule)" pTooltip="Edit"
                      [attr.aria-label]="'Edit ' + rule.name" data-test="edit"></p-button>
                    <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" [disabled]="busy" (onClick)="deleteTarget = rule"
                      pTooltip="Delete" [attr.aria-label]="'Delete ' + rule.name" data-test="delete"></p-button>
                  </ng-container>
                </td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr><td colspan="7" data-test="empty">No rules yet.{{ canEdit ? ' Start with one that assigns new leads round robin.' : '' }}</td></tr>
            </ng-template>
          </p-table>

          <section class="wf-runs" data-test="runs-card">
            <div class="wf-runs-head">
              <h2>Recent runs</h2>
              <div class="wf-filters">
                <p-dropdown [options]="ruleFilterOptions" [(ngModel)]="logRuleId" optionLabel="label" optionValue="value" (onChange)="loadLogs()"
                  ariaLabel="Rule" data-test="log-rule"></p-dropdown>
                <p-dropdown [options]="statusOptions" [(ngModel)]="logStatus" optionLabel="label" optionValue="value" (onChange)="loadLogs()"
                  ariaLabel="Status" data-test="log-status"></p-dropdown>
                <p-button icon="pi pi-refresh" [text]="true" [rounded]="true" (onClick)="loadLogs()" [loading]="logsLoading" pTooltip="Refresh"
                  ariaLabel="Refresh the runs" data-test="log-refresh"></p-button>
              </div>
            </div>
            <p-message *ngIf="logsError" severity="warn" [text]="logsError" data-test="logs-error"></p-message>
            <p-table [value]="logs" [loading]="logsLoading" dataKey="id" [tableStyle]="{ 'min-width': '50rem' }" data-test="logs">
              <ng-template pTemplate="header">
                <tr><th>When</th><th>Rule</th><th>Record</th><th>Result</th><th>What happened</th></tr>
              </ng-template>
              <ng-template pTemplate="body" let-log>
                <tr data-test="log-row">
                  <td data-test="log-time">{{ log.createdAt | date: 'short' }}</td>
                  <td data-test="log-rule-name">{{ log.ruleName }}</td>
                  <td><a [routerLink]="link(log).path" [queryParams]="link(log).query" data-test="log-record">{{ log.entityType }}</a></td>
                  <td><p-tag [value]="log.status" [severity]="runSeverity(log.status)" data-test="log-status-tag"></p-tag></td>
                  <td class="wf-summary" data-test="log-summary">{{ named(log.summary) }}</td>
                </tr>
              </ng-template>
              <ng-template pTemplate="emptymessage">
                <tr><td colspan="5" data-test="logs-empty">No runs yet. A rule runs when its trigger happens and its conditions match.</td></tr>
              </ng-template>
            </p-table>
          </section>
          </ng-container>
        </div>

        <!-- Create / edit -->
        <p-dialog [(visible)]="dialogVisible" [modal]="true" [style]="{ width: '44rem' }" [breakpoints]="{ '720px': '95vw' }"
          [header]="editing ? 'Edit ' + editing.name : 'New rule'" [closable]="!saving" (onHide)="closeDialog()">
          <form class="wf-form" (ngSubmit)="save()" data-test="form" *ngIf="dialogVisible">
            <div class="wf-field">
              <label for="wf-name">Name</label>
              <input pInputText id="wf-name" name="name" [(ngModel)]="form.name" [maxlength]="limits.nameMaxLength" autocomplete="off" data-test="form-name" />
              <small class="wf-error" *ngIf="submitted && errors.name" data-test="error-name">{{ errors.name }}</small>
            </div>
            <div class="wf-row">
              <div class="wf-field">
                <label for="wf-trigger">When</label>
                <p-dropdown inputId="wf-trigger" name="trigger" [(ngModel)]="form.trigger" [options]="triggerOptions" optionLabel="label"
                  optionValue="value" (onChange)="onTriggerChange()" appendTo="body" data-test="form-trigger"></p-dropdown>
              </div>
              <div class="wf-field">
                <label for="wf-action">Do</label>
                <p-dropdown inputId="wf-action" name="action" [(ngModel)]="form.action" [options]="actionOptions" optionLabel="label"
                  optionValue="value" appendTo="body" data-test="form-action"></p-dropdown>
              </div>
            </div>

            <fieldset class="wf-fieldset" data-test="form-conditions">
              <legend>Only if (all must match)</legend>
              <div class="wf-condition" *ngFor="let c of form.conditions; let i = index" data-test="form-condition">
                <select [(ngModel)]="c.field" [name]="'field' + i" (ngModelChange)="onFieldChange(c)" aria-label="Field" data-test="condition-field">
                  <option *ngFor="let f of fields" [value]="f.field">{{ f.label }}</option>
                </select>
                <select [(ngModel)]="c.operator" [name]="'operator' + i" aria-label="Test" data-test="condition-operator">
                  <option *ngFor="let op of operatorsFor(c.field)" [value]="op">{{ operatorLabels[op] }}</option>
                </select>
                <input pInputText *ngIf="needsValue(c)" [(ngModel)]="c.value" [name]="'value' + i" [maxlength]="limits.conditionValueMaxLength"
                  aria-label="Value" autocomplete="off" data-test="condition-value" />
                <p-button icon="pi pi-times" [text]="true" [rounded]="true" severity="secondary" (onClick)="removeCondition(i)"
                  ariaLabel="Remove this condition" data-test="condition-remove"></p-button>
              </div>
              <small class="wf-muted" *ngIf="!form.conditions.length">No conditions: the rule runs every time.</small>
              <small class="wf-error" *ngIf="submitted && errors.conditions" data-test="error-conditions">{{ errors.conditions }}</small>
              <div><p-button label="Add condition" icon="pi pi-plus" [text]="true" (onClick)="addCondition()"
                [disabled]="form.conditions.length >= limits.maxConditions" data-test="condition-add"></p-button></div>
            </fieldset>

            <ng-container>
              <fieldset class="wf-fieldset" *ngIf="form.action === 'AssignOwner'" data-test="form-assign">
                <legend>Assign</legend>
                <div class="wf-radios">
                  <label><input type="radio" name="assignMode" value="RoundRobin" [(ngModel)]="form.assignMode" data-test="assign-round-robin" /> Round robin</label>
                  <label><input type="radio" name="assignMode" value="Specific" [(ngModel)]="form.assignMode" data-test="assign-specific" /> One user</label>
                </div>
                <div class="wf-field" *ngIf="form.assignMode === 'Specific'; else pool">
                  <p-dropdown name="assignUserId" [(ngModel)]="form.assignUserId" [options]="userOptions" optionLabel="label" optionValue="value"
                    placeholder="Choose a user" appendTo="body" ariaLabel="User to assign" data-test="assign-user"></p-dropdown>
                  <small class="wf-error" *ngIf="submitted && errors.assignUserId" data-test="error-assign-user">{{ errors.assignUserId }}</small>
                </div>
                <ng-template #pool>
                  <div class="wf-field">
                    <p-multiSelect name="assignUserIds" [(ngModel)]="form.assignUserIds" [options]="userOptions" optionLabel="label" optionValue="value"
                      defaultLabel="All active staff" appendTo="body" ariaLabel="Users to take turns" data-test="assign-users"></p-multiSelect>
                    <small class="wf-muted">Takes turns in a fixed order. None chosen: every active staff user.</small>
                  </div>
                </ng-template>
                <div class="wf-check" *ngIf="form.trigger === 'InboundMessageReceived'">
                  <p-checkbox inputId="wf-only" name="onlyIfUnassigned" [(ngModel)]="form.onlyIfUnassigned" [binary]="true" data-test="assign-only"></p-checkbox>
                  <label for="wf-only">Only conversations nobody is assigned to</label>
                </div>
                <small class="wf-muted" *ngIf="form.trigger === 'LeadCreated'">A lead is assigned once: by the first matching rule that assigns.</small>
              </fieldset>

              <fieldset class="wf-fieldset" *ngIf="form.action === 'CreateFollowUpTask'" data-test="form-task">
                <legend>Follow-up task</legend>
                <div class="wf-field">
                  <label for="wf-subject">Subject</label>
                  <input pInputText id="wf-subject" name="taskSubject" [(ngModel)]="form.taskSubject" [maxlength]="limits.taskSubjectMaxLength"
                    autocomplete="off" data-test="task-subject" />
                  <small class="wf-error" *ngIf="submitted && errors.taskSubject" data-test="error-task-subject">{{ errors.taskSubject }}</small>
                </div>
                <div class="wf-row">
                  <div class="wf-field">
                    <label for="wf-due">Due in</label>
                    <input pInputText id="wf-due" name="taskDueIn" inputmode="numeric" [(ngModel)]="form.taskDueIn" autocomplete="off" data-test="task-due" />
                    <small class="wf-error" *ngIf="submitted && errors.taskDueIn" data-test="error-task-due">{{ errors.taskDueIn }}</small>
                  </div>
                  <div class="wf-field">
                    <label for="wf-unit">Unit</label>
                    <p-dropdown inputId="wf-unit" name="taskDueUnit" [(ngModel)]="form.taskDueUnit" [options]="unitOptions" optionLabel="label"
                      optionValue="value" appendTo="body" data-test="task-unit"></p-dropdown>
                  </div>
                </div>
                <div class="wf-radios">
                  <label><input type="radio" name="taskAssignTo" value="RecordOwner" [(ngModel)]="form.taskAssignTo" data-test="task-owner" /> The owner</label>
                  <label><input type="radio" name="taskAssignTo" value="Specific" [(ngModel)]="form.taskAssignTo" data-test="task-specific" /> One user</label>
                </div>
                <div class="wf-field" *ngIf="form.taskAssignTo === 'Specific'">
                  <p-dropdown name="taskUserId" [(ngModel)]="form.taskUserId" [options]="userOptions" optionLabel="label" optionValue="value"
                    placeholder="Choose a user" appendTo="body" ariaLabel="User the task is for" data-test="task-user"></p-dropdown>
                  <small class="wf-error" *ngIf="submitted && errors.taskUserId" data-test="error-task-user">{{ errors.taskUserId }}</small>
                </div>
                <small class="wf-muted">Linked to the lead, or to the conversation and the records it is linked to.</small>
              </fieldset>

              <fieldset class="wf-fieldset" *ngIf="form.action === 'SendAutoReply'" data-test="form-reply">
                <legend>Automated reply</legend>
                <div class="wf-field">
                  <label for="wf-reply">Text</label>
                  <textarea pInputTextarea id="wf-reply" name="replyText" rows="3" [(ngModel)]="form.replyText" [maxlength]="limits.autoReplyMaxLength"
                    data-test="reply-text"></textarea>
                  <small class="wf-error" *ngIf="submitted && errors.replyText" data-test="error-reply-text">{{ errors.replyText }}</small>
                </div>
                <div class="wf-field">
                  <label for="wf-cooldown">At most once per conversation every (minutes)</label>
                  <input pInputText id="wf-cooldown" name="replyCooldown" inputmode="numeric" [(ngModel)]="form.replyCooldown" autocomplete="off"
                    data-test="reply-cooldown" />
                  <small class="wf-error" *ngIf="submitted && errors.replyCooldown" data-test="error-reply-cooldown">{{ errors.replyCooldown }}</small>
                </div>
                <small class="wf-muted">Loop guards: never in answer to an echo of an automated reply, and at most 3 automated replies per
                  conversation an hour. It does not count as the first response for the SLA.</small>
              </fieldset>
            </ng-container>

            <div class="wf-row">
              <div class="wf-field">
                <label for="wf-order">Order</label>
                <input pInputText id="wf-order" name="executionOrder" inputmode="numeric" [(ngModel)]="form.executionOrder" placeholder="After the others"
                  autocomplete="off" data-test="form-order" />
                <small class="wf-error" *ngIf="submitted && errors.executionOrder" data-test="error-order">{{ errors.executionOrder }}</small>
              </div>
              <div class="wf-check wf-check-end">
                <p-checkbox inputId="wf-enabled" name="isEnabled" [(ngModel)]="form.isEnabled" [binary]="true" data-test="form-enabled"></p-checkbox>
                <label for="wf-enabled">Enabled</label>
              </div>
            </div>

            <p-message *ngIf="dialogError" severity="error" [text]="dialogError" data-test="dialog-error"></p-message>
            <div class="wf-buttons">
              <p-button type="button" label="Cancel" severity="secondary" [text]="true" [disabled]="saving" (onClick)="dialogVisible = false"
                data-test="cancel"></p-button>
              <p-button type="submit" [label]="editing ? 'Save' : 'Create'" icon="pi pi-check" [loading]="saving" data-test="save"></p-button>
            </div>
          </form>
        </p-dialog>

        <!-- Delete -->
        <p-dialog [visible]="!!deleteTarget" (visibleChange)="onDeleteVisibleChange($event)" [modal]="true"
          [style]="{ width: '28rem' }" [breakpoints]="{ '640px': '95vw' }" header="Delete rule" [closable]="!deleting">
          <ng-container *ngIf="deleteTarget">
            <p data-test="delete-text">Delete <strong>{{ deleteTarget.name }}</strong>? Its past runs stay in the list. To pause it instead, switch it off.</p>
            <p-message *ngIf="deleteError" severity="error" [text]="deleteError" data-test="delete-error"></p-message>
            <div class="wf-buttons">
              <p-button label="Cancel" severity="secondary" [text]="true" [disabled]="deleting" (onClick)="deleteTarget = null" data-test="delete-cancel"></p-button>
              <p-button label="Delete" icon="pi pi-trash" severity="danger" [loading]="deleting" (onClick)="confirmDelete()" data-test="delete-confirm"></p-button>
            </div>
          </ng-container>
        </p-dialog>`,
    styles: [`
        .wf-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
        .wf-title h1 { margin: 0 0 .25rem; }
        .wf-hint { margin: 0; max-width: 46rem; }
        .wf-muted { color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .wf-block { display: block; margin-top: .2rem; }
        .wf-name { font-weight: 600; }
        .wf-off td { opacity: .6; }
        .wf-actions { width: 9rem; white-space: nowrap; text-align: right; }
        .wf-summary { max-width: 30rem; overflow-wrap: anywhere; }
        .wf-runs { margin-top: 2rem; }
        .wf-runs-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: .75rem; }
        .wf-runs-head h2 { margin: 0; font-size: 1.15rem; }
        .wf-filters { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
        .wf-form { display: flex; flex-direction: column; gap: 1rem; }
        .wf-field { display: flex; flex-direction: column; gap: .3rem; flex: 1; min-width: 0; }
        .wf-field > label { font-weight: 600; font-size: .875rem; }
        .wf-field input, .wf-field textarea { width: 100%; }
        .wf-row { display: flex; gap: 1rem; flex-wrap: wrap; }
        .wf-fieldset { border: 1px solid var(--surface-border, var(--brand-border)); border-radius: 6px; padding: .75rem 1rem; display: flex;
          flex-direction: column; gap: .6rem; margin: 0; min-width: 0; }
        .wf-fieldset legend { font-weight: 600; font-size: .875rem; padding: 0 .25rem; }
        .wf-condition { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1.4fr) auto; gap: .5rem; align-items: center; }
        .wf-condition select { padding: .5rem; border: 1px solid var(--surface-border, var(--brand-border-strong)); border-radius: 6px; background: transparent; color: inherit; min-width: 0; }
        @media (max-width: 640px) { .wf-condition { grid-template-columns: minmax(0, 1fr); } }
        .wf-radios { display: flex; gap: 1.25rem; flex-wrap: wrap; }
        .wf-radios label { display: inline-flex; gap: .4rem; align-items: center; }
        .wf-check { display: flex; align-items: center; gap: .5rem; }
        .wf-check-end { align-self: flex-end; padding-bottom: .6rem; }
        .wf-error { color: var(--red-600, var(--brand-danger)); overflow-wrap: anywhere; }
        .wf-buttons { display: flex; justify-content: flex-end; gap: .5rem; margin-top: .5rem; }
        p-message { display: block; margin-bottom: 1rem; }`],
})
export class WorkflowsComponent implements OnInit, OnDestroy {
    private readonly service = inject(WorkflowsService);
    private loadSubscription?: Subscription;
    private logsSubscription?: Subscription;

    readonly limits = WORKFLOW_RULES;
    readonly triggerLabels: Record<string, string> = TRIGGER_LABELS;
    readonly operatorLabels: Record<string, string> = OPERATOR_LABELS;
    readonly triggerOptions: Option[] = WORKFLOW_TRIGGERS.map(value => ({ value, label: TRIGGER_LABELS[value] }));
    readonly unitOptions: Option[] = [{ value: 'Hours', label: 'Hours' }, { value: 'Days', label: 'Days' }];
    readonly statusOptions: Option[] = [{ value: '', label: 'Every result' }, { value: 'Succeeded', label: 'Succeeded' },
        { value: 'Skipped', label: 'Skipped' }, { value: 'Failed', label: 'Failed' }];

    rules: WorkflowRule[] = [];
    users: WorkflowAssignee[] = [];
    canEdit = false;
    loading = true;
    loadError: string | null = null;
    status: Status | null = null;
    busy = false;

    logs: WorkflowLog[] = [];
    logsLoading = false;
    logsError: string | null = null;
    logRuleId = '';
    logStatus = '';

    dialogVisible = false;
    editing: WorkflowRule | null = null;
    form: RuleForm = emptyRuleForm();
    submitted = false;
    saving = false;
    dialogError: string | null = null;

    deleteTarget: WorkflowRule | null = null;
    deleting = false;
    deleteError: string | null = null;

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.loadSubscription?.unsubscribe();
        this.logsSubscription?.unsubscribe();
    }

    get errors(): RuleFormErrors {
        return ruleFormErrors(this.form);
    }

    get fields() {
        return WORKFLOW_FIELDS[this.form.trigger];
    }

    get actionOptions(): Option[] {
        return actionsFor(this.form.trigger).map(value => ({ value, label: ACTION_LABELS[value] }));
    }

    get userOptions(): Option[] {
        return this.users.map(u => ({ value: u.id, label: u.displayName || u.email || u.id }));
    }

    get ruleFilterOptions(): Option[] {
        return [{ value: '', label: 'Every rule' }, ...this.rules.map(r => ({ value: r.id, label: r.name }))];
    }

    conditionText(trigger: WorkflowTrigger, c: WorkflowCondition): string {
        return conditionText(trigger, c);
    }

    actionText(rule: WorkflowRule): string {
        return actionText(rule, id => this.nameOf(id));
    }

    nameOf(id: string): string {
        const user = this.users.find(u => u.id.toLowerCase() === id.toLowerCase());
        return user ? (user.displayName || user.email || id) : id || 'nobody';
    }

    /** A run's summary with the user ids it names replaced by their names. */
    named(summary: string): string {
        return this.users.reduce((text, u) => u.displayName ? text.split(`user ${u.id}`).join(u.displayName) : text, summary);
    }

    link(log: WorkflowLog) {
        return recordLink(log);
    }

    runSeverity(status: WorkflowRunStatus | null): 'success' | 'warning' | 'danger' | 'secondary' {
        return status ? RUN_SEVERITY[status] ?? 'secondary' : 'secondary';
    }

    operatorsFor(field: string): string[] {
        const kind = this.fields.find(f => f.field === field)?.kind ?? 'text';
        return OPERATORS[kind];
    }

    needsValue(c: ConditionForm): boolean {
        return !NO_VALUE_OPERATORS.has(c.operator);
    }

    load(): void {
        this.loadSubscription?.unsubscribe();
        this.loading = true;
        this.loadError = null;
        this.loadSubscription = forkJoin({
            list: this.service.list(),
            // Without the user list the page still works: ids are shown instead of names.
            users: this.service.assignees().pipe(catchError(() => of([] as WorkflowAssignee[]))),
        }).subscribe({
            next: ({ list, users }) => {
                this.rules = list.items;
                this.canEdit = list.canEdit;
                this.users = users;
                this.loading = false;
                this.loadLogs();
            },
            error: error => {
                this.rules = [];
                this.canEdit = false;
                this.loadError = workflowErrorMessage(error);
                this.loading = false;
            },
        });
    }

    loadLogs(): void {
        this.logsSubscription?.unsubscribe();
        this.logsLoading = true;
        this.logsError = null;
        this.logsSubscription = this.service.logs({ ruleId: this.logRuleId || null, status: (this.logStatus || null) as WorkflowRunStatus | null })
            .subscribe({
                next: logs => {
                    this.logs = logs;
                    this.logsLoading = false;
                },
                error: error => {
                    this.logs = [];
                    this.logsError = workflowErrorMessage(error, 'load the recent runs');
                    this.logsLoading = false;
                },
            });
    }

    showRuns(rule: WorkflowRule): void {
        this.logRuleId = rule.id;
        this.logStatus = '';
        this.loadLogs();
    }

    openCreate(): void {
        this.editing = null;
        this.form = emptyRuleForm();
        this.openDialog();
    }

    openEdit(rule: WorkflowRule): void {
        this.editing = rule;
        this.form = ruleToForm(rule);
        this.openDialog();
    }

    private openDialog(): void {
        this.submitted = false;
        this.dialogError = null;
        this.status = null;
        this.dialogVisible = true;
    }

    closeDialog(): void {
        this.dialogVisible = false;
        this.editing = null;
        this.dialogError = null;
        this.submitted = false;
    }

    /** Another trigger: conditions of the old one no longer fit, and an automated reply needs a conversation. */
    onTriggerChange(): void {
        this.form.conditions = [];
        if (!actionsFor(this.form.trigger).includes(this.form.action)) { this.form.action = 'AssignOwner'; }
    }

    addCondition(): void {
        const first = this.fields[0];
        this.form.conditions = [...this.form.conditions, { field: first.field, operator: OPERATORS[first.kind][0], value: '' }];
    }

    removeCondition(index: number): void {
        this.form.conditions = this.form.conditions.filter((_, i) => i !== index);
    }

    onFieldChange(c: ConditionForm): void {
        const ops = this.operatorsFor(c.field);
        if (!ops.includes(c.operator)) { c.operator = ops[0]; }
    }

    save(): void {
        if (this.saving) { return; }
        this.submitted = true;
        this.dialogError = null;
        if (Object.keys(this.errors).length) { return; }
        const editing = this.editing;
        const body = ruleBody(this.form);
        const request: Observable<WorkflowRule> = editing ? this.service.update(editing.id, body) : this.service.create(body);
        this.saving = true;
        request.subscribe({
            next: saved => {
                this.saving = false;
                this.closeDialog();
                this.say('success', editing ? `${saved.name} was saved.` : `${saved.name} was created.`);
                this.load();
            },
            error: error => {
                this.saving = false;
                this.dialogError = workflowErrorMessage(error, editing ? 'save the rule' : 'create the rule');
            },
        });
    }

    toggle(rule: WorkflowRule, enabled: boolean): void {
        if (!this.canEdit || this.busy) { return; }
        this.busy = true;
        this.status = null;
        this.service.update(rule.id, { isEnabled: enabled }).subscribe({
            next: saved => {
                this.busy = false;
                this.rules = this.rules.map(r => (r.id === saved.id ? saved : r));
                this.say('success', `${saved.name} is ${saved.isEnabled ? 'on' : 'off'}.`);
            },
            error: error => {
                this.busy = false;
                this.rules = [...this.rules]; // the switch goes back to what is saved
                this.say('error', workflowErrorMessage(error, 'change the rule'));
            },
        });
    }

    onDeleteVisibleChange(visible: boolean): void {
        if (!visible && !this.deleting) {
            this.deleteTarget = null;
            this.deleteError = null;
        }
    }

    confirmDelete(): void {
        const target = this.deleteTarget;
        if (!target || this.deleting) { return; }
        this.deleting = true;
        this.deleteError = null;
        this.service.remove(target.id).subscribe({
            next: () => {
                this.deleting = false;
                this.deleteTarget = null;
                if (this.logRuleId === target.id) { this.logRuleId = ''; }
                this.say('success', `${target.name} was deleted.`);
                this.load();
            },
            error: error => {
                this.deleting = false;
                this.deleteError = workflowErrorMessage(error, 'delete the rule');
            },
        });
    }

    private say(severity: Status['severity'], text: string): void {
        this.status = { severity, text };
    }
}
