import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's workflow contracts (Services/CRM/Workflows/WorkflowsEndpoint.cs, WorkflowDefinitions.cs) ----

export const WORKFLOW_TRIGGERS = ['LeadCreated', 'InboundMessageReceived'] as const;
export type WorkflowTrigger = typeof WORKFLOW_TRIGGERS[number];

export const WORKFLOW_ACTIONS = ['AssignOwner', 'CreateFollowUpTask', 'SendAutoReply'] as const;
export type WorkflowAction = typeof WORKFLOW_ACTIONS[number];

export type WorkflowRunStatus = 'Succeeded' | 'Skipped' | 'Failed';

export const TRIGGER_LABELS: Record<WorkflowTrigger, string> = {
    LeadCreated: 'A lead is created',
    InboundMessageReceived: 'A customer message arrives',
};

export const ACTION_LABELS: Record<WorkflowAction, string> = {
    AssignOwner: 'Assign an owner',
    CreateFollowUpTask: 'Create a follow-up task',
    SendAutoReply: 'Send an automated reply',
};

/** The actions a trigger may run: an automated reply needs a conversation. */
export function actionsFor(trigger: WorkflowTrigger): WorkflowAction[] {
    return WORKFLOW_ACTIONS.filter(a => a !== 'SendAutoReply' || trigger === 'InboundMessageReceived');
}

export type FieldKind = 'text' | 'number' | 'flag';

export interface WorkflowField { field: string; label: string; kind: FieldKind }

/** The fields each trigger's conditions can test (the API's WorkflowDefinitions.Fields). */
export const WORKFLOW_FIELDS: Record<WorkflowTrigger, WorkflowField[]> = {
    LeadCreated: [
        { field: 'sourceChannel', label: 'Source channel', kind: 'text' },
        { field: 'company', label: 'Company', kind: 'text' },
        { field: 'title', label: 'Title', kind: 'text' },
        { field: 'industry', label: 'Industry', kind: 'text' },
        { field: 'country', label: 'Country', kind: 'text' },
        { field: 'city', label: 'City', kind: 'text' },
        { field: 'email', label: 'E-mail', kind: 'text' },
        { field: 'amount', label: 'Amount', kind: 'number' },
    ],
    InboundMessageReceived: [
        { field: 'channelType', label: 'Channel type', kind: 'text' },
        { field: 'messageText', label: 'Message text', kind: 'text' },
        { field: 'isNewConversation', label: 'New conversation', kind: 'flag' },
        { field: 'isAssigned', label: 'Conversation assigned', kind: 'flag' },
        { field: 'isLinked', label: 'Linked to a record', kind: 'flag' },
        { field: 'channelAccountId', label: 'Channel account id', kind: 'text' },
    ],
};

export const OPERATORS: Record<FieldKind, string[]> = {
    text: ['equals', 'notEquals', 'contains', 'startsWith', 'isEmpty', 'isNotEmpty'],
    number: ['equals', 'notEquals', 'greaterThan', 'lessThan', 'isEmpty', 'isNotEmpty'],
    flag: ['isTrue', 'isFalse'],
};

export const OPERATOR_LABELS: Record<string, string> = {
    equals: 'is', notEquals: 'is not', contains: 'contains', startsWith: 'starts with', isEmpty: 'is empty', isNotEmpty: 'is not empty',
    greaterThan: 'is more than', lessThan: 'is less than', isTrue: 'is yes', isFalse: 'is no',
};

/** Operators that take no value. */
export const NO_VALUE_OPERATORS = new Set(['isEmpty', 'isNotEmpty', 'isTrue', 'isFalse']);

export interface WorkflowCondition { field: string; operator: string; value?: string | null }

export interface AssignOwnerConfig { mode: 'Specific' | 'RoundRobin'; userId?: string | null; userIds?: string[]; onlyIfUnassigned?: boolean }
export interface FollowUpTaskConfig { subject: string; dueIn: number; dueUnit: 'Hours' | 'Days'; assignTo?: 'RecordOwner' | 'Specific'; userId?: string | null }
export interface AutoReplyConfig { text: string; cooldownMinutes?: number }
export type ActionConfig = AssignOwnerConfig | FollowUpTaskConfig | AutoReplyConfig;

export interface WorkflowRule {
    id: string;
    name: string;
    isEnabled: boolean;
    trigger: WorkflowTrigger;
    conditions: WorkflowCondition[];
    action: WorkflowAction;
    actionConfig: Record<string, unknown>;
    executionOrder: number;
    createdAt: string;
    lastRunAt: string | null;
    lastRunStatus: WorkflowRunStatus | null;
}

/** The rules, and whether the caller may change them (CRM.Admin; managers only read). */
export interface WorkflowRuleList { items: WorkflowRule[]; canEdit: boolean }

export interface WorkflowRuleBody {
    name?: string;
    isEnabled?: boolean;
    trigger?: WorkflowTrigger;
    conditions?: WorkflowCondition[];
    action?: WorkflowAction;
    actionConfig?: ActionConfig;
    executionOrder?: number;
}

export interface WorkflowLog {
    id: string;
    ruleId: string;
    ruleName: string;
    trigger: WorkflowTrigger;
    action: WorkflowAction;
    entityType: 'Lead' | 'Conversation';
    entityId: string;
    status: WorkflowRunStatus;
    summary: string;
    createdAt: string;
}

export interface WorkflowAssignee { id: string; displayName: string | null; email: string | null }

/** The API's limits, checked here first. */
export const WORKFLOW_RULES = {
    nameMaxLength: 100,
    maxConditions: 10,
    conditionValueMaxLength: 200,
    taskSubjectMaxLength: 200,
    maxDueHours: 24 * 365,
    maxDueDays: 365,
    autoReplyMaxLength: 1000,
    defaultCooldownMinutes: 24 * 60,
    maxCooldownMinutes: 7 * 24 * 60,
    logTake: 50,
} as const;

/** api/{tenant}/CRM/Workflows/v1[/path]; AuthInterceptor fills in the tenant. */
export function workflowsUrl(path = ''): string {
    const base = getUrl('Workflows').replace(/\/+$/, '');
    return path ? `${base}/${path}` : base;
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

/** What to tell the user when a call fails; `what` names what was being done ("save the rule"). */
export function workflowErrorMessage(error: unknown, what = 'load the workflow rules'): string {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 409 && problem?.detail) { return problem.detail; }
        if (error.status === 400 && problem?.errors) {
            const reasons = Object.values(problem.errors).flat();
            if (reasons.length) { return reasons.join(' '); }
        }
        if (error.status === 400) { return 'The rule is not valid. Check what you entered.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) {
            return problem?.title === 'NotAManager'
                ? 'Workflow rules are for workspace administrators and managers.'
                : 'Only workspace administrators can change workflow rules.';
        }
        if (error.status === 404) { return 'This rule no longer exists. It may have been deleted by someone else.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Could not ${what}. Try again in a moment.`;
}

/** Workflow rules, their runs and the users they can assign to (admins change, managers read; the API enforces it). */
@Injectable({ providedIn: 'root' })
export class WorkflowsService {
    private readonly http = inject(HttpClient);

    list(): Observable<WorkflowRuleList> {
        return this.http.get<WorkflowRuleList>(workflowsUrl());
    }

    create(body: WorkflowRuleBody): Observable<WorkflowRule> {
        return this.http.post<WorkflowRule>(workflowsUrl(), body);
    }

    /** What is sent changes; what is left out stays. */
    update(id: string, body: WorkflowRuleBody): Observable<WorkflowRule> {
        return this.http.put<WorkflowRule>(workflowsUrl(id), body);
    }

    remove(id: string): Observable<void> {
        return this.http.delete<void>(workflowsUrl(id));
    }

    /** Recent runs, newest first. */
    logs(filter: { ruleId?: string | null; status?: WorkflowRunStatus | null } = {}, take: number = WORKFLOW_RULES.logTake): Observable<WorkflowLog[]> {
        let params = new HttpParams().set('take', String(take));
        if (filter.ruleId) { params = params.set('ruleId', filter.ruleId); }
        if (filter.status) { params = params.set('status', filter.status); }
        return this.http.get<WorkflowLog[]>(workflowsUrl('logs'), { params });
    }

    assignees(): Observable<WorkflowAssignee[]> {
        return this.http.get<WorkflowAssignee[]>(workflowsUrl('assignees'));
    }
}
