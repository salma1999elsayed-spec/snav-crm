import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Observable, delay, of, switchMap, throwError, timer } from 'rxjs';
import {
    WorkflowsComponent, actionConfigOf, actionText, conditionText, emptyRuleForm, recordLink, ruleBody, ruleFormErrors, ruleToForm,
} from './workflows.component';
import { WorkflowAssignee, WorkflowLog, WorkflowRule, WorkflowRuleList, WorkflowsService } from './workflows.service';
import { SETTINGS_ROUTES } from '../settings.module';

const rule = (over: Partial<WorkflowRule>): WorkflowRule => ({
    id: 'r', name: 'R', isEnabled: true, trigger: 'LeadCreated', conditions: [], action: 'AssignOwner',
    actionConfig: { mode: 'RoundRobin', userIds: [] }, executionOrder: 10, createdAt: '2026-11-29T10:00:00Z', lastRunAt: null, lastRunStatus: null, ...over,
});
const ROUND_ROBIN = rule({
    id: 'rr', name: 'Web leads round robin', conditions: [{ field: 'sourceChannel', operator: 'equals', value: 'Web' }],
    actionConfig: { mode: 'RoundRobin', userIds: ['u1', 'u2'] }, lastRunAt: '2026-11-29T11:00:00Z', lastRunStatus: 'Succeeded',
});
const REPLY = rule({
    id: 'ar', name: 'Acknowledge', trigger: 'InboundMessageReceived', action: 'SendAutoReply', executionOrder: 20, isEnabled: false,
    conditions: [{ field: 'isNewConversation', operator: 'isTrue' }], actionConfig: { text: 'Thanks!', cooldownMinutes: 60 },
});
const USERS: WorkflowAssignee[] = [{ id: 'u1', displayName: 'Rae One', email: 'rae@x.test' }, { id: 'u2', displayName: 'Rob Two', email: null }];
const LOGS: WorkflowLog[] = [
    { id: 'l1', ruleId: 'rr', ruleName: 'Web leads round robin', trigger: 'LeadCreated', action: 'AssignOwner', entityType: 'Lead', entityId: 'lead-1',
        status: 'Succeeded', summary: 'Lead assigned to user u1 (round robin of 2).', createdAt: '2026-11-29T11:00:00Z' },
    { id: 'l2', ruleId: 'ar', ruleName: 'Acknowledge', trigger: 'InboundMessageReceived', action: 'SendAutoReply', entityType: 'Conversation',
        entityId: 'conv-1', status: 'Skipped', summary: 'Cooldown: this rule already replied in this conversation within 60 minutes.', createdAt: '2026-11-29T10:59:00Z' },
];
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('WorkflowsComponent (/crm/settings/workflows)', () => {
    let fixture: ComponentFixture<WorkflowsComponent>;
    let component: WorkflowsComponent;
    let service: jasmine.SpyObj<WorkflowsService>;
    let element: HTMLElement;
    let list: WorkflowRuleList;

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(WorkflowsComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        await settle();
    }

    async function settle(): Promise<void> {
        for (let i = 0; i < 2; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise(resolve => setTimeout(resolve));
        }
        fixture.detectChanges();
    }

    const later = <T>(value: T): Observable<T> => of(value).pipe(delay(0));
    const failLater = (error: unknown) => timer(0).pipe(switchMap(() => throwError(() => error)));
    const rows = () => Array.from(element.querySelectorAll('[data-test=rule-row]'));
    const text = (selector: string, root: ParentNode = element) => root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const click = (selector: string, root: ParentNode = element) => {
        const target = (root.querySelector(selector) ?? document.querySelector(selector)) as HTMLElement;
        (target.querySelector('button') ?? target).click();
    };

    beforeEach(() => {
        list = { items: [ROUND_ROBIN, REPLY], canEdit: true };
        service = jasmine.createSpyObj<WorkflowsService>('WorkflowsService', ['list', 'create', 'update', 'remove', 'logs', 'assignees']);
        service.list.and.callFake(() => later(list));
        service.assignees.and.callFake(() => later(USERS));
        service.logs.and.callFake(() => later(LOGS));
        TestBed.configureTestingModule({
            imports: [WorkflowsComponent],
            providers: [provideNoopAnimations(), provideRouter([]), { provide: WorkflowsService, useValue: service }],
        });
    });

    it('lists rules (trigger, conditions, action with user names, order, last run) and recent runs with record links', async () => {
        await create();
        const [rr, ar] = rows();
        expect(text('[data-test=name]', rr)).toBe('Web leads round robin');
        expect(text('[data-test=trigger]', rr)).toBe('A lead is created');
        expect(text('[data-test=condition]', rr)).toBe('Source channel is "Web"');
        expect(text('[data-test=action]', rr)).toBe('Round robin among Rae One, Rob Two');
        expect(text('[data-test=order]', rr)).toBe('10');
        expect(text('[data-test=last-run]', rr)).toContain('Succeeded');
        expect(text('[data-test=trigger]', ar)).toBe('A customer message arrives');
        expect(text('[data-test=condition]', ar)).toBe('New conversation is yes');
        expect(text('[data-test=action]', ar)).toBe('Reply "Thanks!" (at most once per 60 min per conversation)');
        expect(text('[data-test=last-run]', ar)).toBe('Never');
        expect(ar.classList).toContain('wf-off');
        expect(element.querySelector('[data-test=new]')).not.toBeNull();
        expect(rr.querySelector('[data-test=edit]')).not.toBeNull();
        expect(element.querySelector('[data-test=read-only]')).toBeNull();

        const runs = Array.from(element.querySelectorAll('[data-test=log-row]'));
        expect(runs.length).toBe(2);
        expect(text('[data-test=log-summary]', runs[0])).toBe('Lead assigned to Rae One (round robin of 2).');
        expect(runs[0].querySelector('[data-test=log-record]')!.getAttribute('href')).toBe('/crm/leads/detail/lead-1');
        expect(runs[1].querySelector('[data-test=log-record]')!.getAttribute('href')).toBe('/crm/conversations?id=conv-1');
        expect(text('[data-test=log-status-tag]', runs[1])).toBe('Skipped');
        expect(service.logs).toHaveBeenCalledWith({ ruleId: null, status: null });
    });

    it('is read-only for a manager: the rules and runs, no way to change them', async () => {
        list = { items: [ROUND_ROBIN], canEdit: false };
        await create();
        expect(text('[data-test=read-only]')).toContain('Only workspace administrators can change them');
        expect(element.querySelector('[data-test=new]')).toBeNull();
        expect(rows()[0].querySelector('[data-test=edit]')).toBeNull();
        expect(rows()[0].querySelector('[data-test=delete]')).toBeNull();
        component.toggle(ROUND_ROBIN, false);
        expect(service.update).not.toHaveBeenCalled();
        expect(rows()[0].querySelector('[data-test=runs]')).not.toBeNull();
    });

    it('shows the API\'s refusal instead of the page for someone who is not a manager', async () => {
        service.list.and.callFake(() => failLater(problem(403, { title: 'NotAManager' })));
        await create();
        expect(text('[data-test=load-error]')).toContain('for workspace administrators and managers');
        expect(element.querySelector('[data-test=rules]')).toBeNull();
        expect(element.querySelector('[data-test=runs-card]')).toBeNull();
        expect(service.logs).not.toHaveBeenCalled();
    });

    it('creates a rule: checks it first, then posts the whole rule and reloads', async () => {
        await create();
        click('[data-test=new]');
        await settle();
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-name]')).toBe('Name is required.');
        expect(service.create).not.toHaveBeenCalled();

        component.form.name = '  Call new web leads ';
        component.form.action = 'CreateFollowUpTask';
        component.addCondition();
        component.form.conditions[0] = { field: 'company', operator: 'contains', value: ' Acme ' };
        component.form.taskSubject = 'Call';
        component.form.taskDueIn = '4';
        component.form.taskDueUnit = 'Hours';
        service.create.and.returnValue(later({ ...ROUND_ROBIN, id: 'new', name: 'Call new web leads' }));
        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            name: 'Call new web leads', isEnabled: true, trigger: 'LeadCreated', action: 'CreateFollowUpTask',
            conditions: [{ field: 'company', operator: 'contains', value: 'Acme' }],
            actionConfig: { subject: 'Call', dueIn: 4, dueUnit: 'Hours', assignTo: 'RecordOwner' },
        });
        expect(text('[data-test=status]')).toContain('Call new web leads was created.');
        expect(service.list).toHaveBeenCalledTimes(2);
        expect(component.dialogVisible).toBeFalse();
    });

    it('shows why the API refused a rule in the dialog', async () => {
        await create();
        component.openEdit(ROUND_ROBIN);
        await settle();
        service.update.and.returnValue(failLater(problem(400, { errors: { 'actionConfig.userIds': ['Not an active staff user of this workspace: u9.'] } })));
        click('[data-test=save]');
        await settle();
        expect(service.update).toHaveBeenCalledWith('rr', jasmine.objectContaining({ name: 'Web leads round robin', actionConfig: { mode: 'RoundRobin', userIds: ['u1', 'u2'], onlyIfUnassigned: true } }));
        expect(text('[data-test=dialog-error]')).toBe('Not an active staff user of this workspace: u9.');
        expect(component.dialogVisible).toBeTrue();
    });

    it('switches a rule on and off, and puts the switch back when that fails', async () => {
        await create();
        service.update.and.returnValue(later({ ...ROUND_ROBIN, isEnabled: false }));
        component.toggle(ROUND_ROBIN, false);
        await settle();
        expect(service.update).toHaveBeenCalledWith('rr', { isEnabled: false });
        expect(component.rules[0].isEnabled).toBeFalse();
        expect(text('[data-test=status]')).toContain('is off');

        service.update.and.returnValue(failLater(problem(403)));
        component.toggle(component.rules[0], true);
        await settle();
        expect(component.rules[0].isEnabled).toBeFalse();
        expect(text('[data-test=status]')).toContain('Only workspace administrators can change workflow rules.');
    });

    it('deletes a rule after asking, and reports a failure in the dialog', async () => {
        await create();
        click('[data-test=delete]', rows()[1]);
        await settle();
        expect(text('[data-test=delete-text]')).toContain('Delete Acknowledge?');
        service.remove.and.returnValue(failLater(problem(404)));
        click('[data-test=delete-confirm]');
        await settle();
        expect(text('[data-test=delete-error]')).toContain('no longer exists');

        service.remove.and.returnValue(later(undefined));
        click('[data-test=delete-confirm]');
        await settle();
        expect(service.remove).toHaveBeenCalledWith('ar');
        expect(component.deleteTarget).toBeNull();
        expect(text('[data-test=status]')).toContain('Acknowledge was deleted.');
        expect(service.list).toHaveBeenCalledTimes(2);
    });

    it('shows one rule\'s runs, and a calm note when the runs cannot be read', async () => {
        await create();
        click('[data-test=runs]', rows()[1]);
        await settle();
        expect(service.logs).toHaveBeenCalledWith({ ruleId: 'ar', status: null });
        service.logs.and.callFake(() => failLater(problem(0)));
        component.loadLogs();
        await settle();
        expect(text('[data-test=logs-error]')).toContain('cannot be reached');
        expect(rows().length).toBe(2); // the rules stay
    });

    it('changing the trigger drops conditions that no longer fit and an automated reply on leads', async () => {
        await create();
        component.openEdit(REPLY);
        expect(component.actionOptions.map(o => o.value)).toContain('SendAutoReply');
        component.form.trigger = 'LeadCreated';
        component.onTriggerChange();
        expect(component.form.conditions).toEqual([]);
        expect(component.form.action).toBe('AssignOwner');
        expect(component.actionOptions.map(o => o.value)).toEqual(['AssignOwner', 'CreateFollowUpTask']);
    });

    it('is routed at /crm/settings/workflows without the admin guard (managers read it)', () => {
        const route = SETTINGS_ROUTES.find(r => r.path === 'workflows')!;
        expect(route.canActivate).toBeUndefined();
        expect(route.data?.['breadcrumb']).toBe('Workflows');
    });
});

describe('workflow rule helpers', () => {
    it('checks a form as the API does', () => {
        const form = emptyRuleForm('InboundMessageReceived');
        expect(ruleFormErrors(form)).toEqual({ name: 'Name is required.' });
        form.name = 'x';
        form.conditions = [{ field: 'messageText', operator: 'contains', value: ' ' }];
        expect(ruleFormErrors(form).conditions).toContain('needs a value');
        form.conditions = [{ field: 'isAssigned', operator: 'isFalse', value: '' }];
        form.assignMode = 'Specific';
        expect(ruleFormErrors(form)).toEqual({ assignUserId: 'Choose the user to assign.' });
        form.action = 'SendAutoReply';
        form.replyCooldown = '0';
        expect(Object.keys(ruleFormErrors(form)).sort()).toEqual(['replyCooldown', 'replyText']);
        form.action = 'CreateFollowUpTask';
        form.taskSubject = 'Call';
        form.taskDueUnit = 'Days';
        form.taskDueIn = '366';
        expect(ruleFormErrors(form)).toEqual({ taskDueIn: 'A whole number from 0 to 365.' });
        form.taskDueUnit = 'Hours';
        expect(ruleFormErrors(form)).toEqual({});
        form.executionOrder = '-1';
        expect(ruleFormErrors(form).executionOrder).toBeDefined();
        const lead = emptyRuleForm('LeadCreated');
        lead.name = 'n';
        lead.conditions = [{ field: 'amount', operator: 'greaterThan', value: 'many' }];
        expect(ruleFormErrors(lead).conditions).toBe('Amount is compared with a number.');
    });

    it('sends only the chosen action\'s configuration, and no value for value-less tests', () => {
        const form = emptyRuleForm('InboundMessageReceived');
        Object.assign(form, { name: ' Ack ', action: 'SendAutoReply', replyText: ' Thanks ', replyCooldown: '30', executionOrder: '5', isEnabled: false });
        form.conditions = [{ field: 'isNewConversation', operator: 'isTrue', value: 'ignored' }];
        expect(ruleBody(form)).toEqual({
            name: 'Ack', isEnabled: false, trigger: 'InboundMessageReceived', action: 'SendAutoReply',
            conditions: [{ field: 'isNewConversation', operator: 'isTrue' }], actionConfig: { text: 'Thanks', cooldownMinutes: 30 }, executionOrder: 5,
        });
        Object.assign(form, { action: 'AssignOwner', assignMode: 'Specific', assignUserId: 'u1', onlyIfUnassigned: false });
        expect(actionConfigOf(form)).toEqual({ mode: 'Specific', userId: 'u1', onlyIfUnassigned: false });
        Object.assign(form, { action: 'CreateFollowUpTask', taskSubject: 'Call', taskDueIn: '2', taskAssignTo: 'Specific', taskUserId: 'u2' });
        expect(actionConfigOf(form)).toEqual({ subject: 'Call', dueIn: 2, dueUnit: 'Days', assignTo: 'Specific', userId: 'u2' });
    });

    it('reads a stored rule back into the form', () => {
        const form = ruleToForm(REPLY);
        expect([form.name, form.trigger, form.action, form.replyText, form.replyCooldown, form.isEnabled, form.executionOrder])
            .toEqual(['Acknowledge', 'InboundMessageReceived', 'SendAutoReply', 'Thanks!', '60', false, '20']);
        expect(form.conditions).toEqual([{ field: 'isNewConversation', operator: 'isTrue', value: '' }]);
        const assign = ruleToForm(rule({ actionConfig: { mode: 'Specific', userId: 'u2', onlyIfUnassigned: false } }));
        expect([assign.assignMode, assign.assignUserId, assign.onlyIfUnassigned]).toEqual(['Specific', 'u2', false]);
        const task = ruleToForm(rule({ action: 'CreateFollowUpTask', actionConfig: { subject: 'S', dueIn: 3, dueUnit: 'Hours' } }));
        expect([task.taskSubject, task.taskDueIn, task.taskDueUnit, task.taskAssignTo]).toEqual(['S', '3', 'Hours', 'RecordOwner']);
    });

    it('describes conditions, actions and record links', () => {
        const names = (id: string) => ({ u1: 'Rae' } as Record<string, string>)[id] ?? id;
        expect(conditionText('LeadCreated', { field: 'amount', operator: 'greaterThan', value: '1000' })).toBe('Amount is more than "1000"');
        expect(actionText(rule({ actionConfig: { mode: 'RoundRobin', userIds: [] } }), names)).toBe('Round robin among all active staff');
        expect(actionText(rule({ trigger: 'InboundMessageReceived', actionConfig: { mode: 'Specific', userId: 'u1' } }), names)).toBe('Assign to Rae (if unassigned)');
        expect(actionText(rule({ action: 'CreateFollowUpTask', actionConfig: { subject: 'Call', dueIn: 1, dueUnit: 'Days' } }), names))
            .toBe('Task "Call" due in 1 day, for the owner');
        expect(recordLink(LOGS[1])).toEqual({ path: '/crm/conversations', query: { id: 'conv-1' } });
    });
});
