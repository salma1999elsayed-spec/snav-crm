import { Component, OnInit, inject } from '@angular/core';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DorpdownItem } from 'src/app/core/model/dorpdown-item';
import { ActivitiesService } from 'src/app/pages/CRM/activities/activities.service';
import { describeApiError, unwrapEnvelope } from '../../api/crm-api.contract';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { GUID_PATTERN, codeForUpdate, parseServerTimestamp } from '../../crm-payload.util';

/** Adds `n` business days (skipping Sat/Sun) to `from` — used to default a follow-up's due date. */
function addBusinessDays(from: Date, n: number): Date {
  const result = new Date(from);
  let added = 0;
  while (added < n) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) { added++; }
  }
  return result;
}

/**
 * The Activity Detail page (/crm/activities/view/:id, /crm/activities/detail/:id) — a
 * A record view: read-only by default with an Edit toggle, a header
 * banner with key highlights and an action toolbar, and fields grouped into logical sections.
 * The same component also backs /crm/activities/add and /crm/activities/update/:id, which open
 * straight into edit mode since there's nothing to view yet / editing was explicitly requested.
 */
@Component({
  selector: 'app-view-edit-activities',
  templateUrl: './view-edit-activities.component.html',
  styleUrls: ['./view-edit-activities.component.css']
})
export class ViewEditActivitiesComponent implements OnInit {
  form!: FormGroup;

  loading = true;
  saving = false;
  mode: 'view' | 'edit' = 'view';
  isNew = false;
  editId: string | null = null;

  /** The raw fetched record — drives the read-only header/sections. */
  record: any = null;

  /**
   * Why there is no record to show, or null. An activity logged on one device only has a device id
   * the server has never seen: the page used to ask the server for it anyway, open "Untitled
   * Activity", and refuse every save with "[object Object]".
   */
  missingReason: string | null = null;

  /** The name of the activity's account when the server sent only its id (loadAccountName). */
  accountName = '';
  activitiesState: DorpdownItem[] = [];
  activitiesType: DorpdownItem[] = [];
  activitiesPripority: DorpdownItem[] = [];

  // ── Follow-up creation ──────────────────────────────────────────────
  showFollowUpTaskDialog = false;
  showFollowUpEventDialog = false;
  savingFollowUp = false;
  followUpTask = { subject: '', dueDate: null as Date | null, priority: '' };
  followUpEvent = { subject: '', startDateTime: null as Date | null };

  constructor(
    private service: ActivitiesService,
    private messageService: MessageService,
    private confirmationService: ConfirmationService,
    private formBuilder: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
  ) { }

  ngOnInit() {
    this.form = this.formBuilder.group({
      description: [{ value: '', disabled: false }, Validators.required],
      arabicDescription: [{ value: '', disabled: false }, Validators.required],
      startDateTime: [{ value: '', disabled: false }, Validators.required],
      endDateTime: [{ value: '', disabled: false }, Validators.required],
      // Not required: Validators.required on a boolean checkbox treats an unchecked (false)
      // value as invalid, which silently blocks saving any non-all-day activity.
      allDay: [{ value: false, disabled: false }],
      nextIntermediateDate: [{ value: '', disabled: false }, Validators.required],
      account: [{ value: '', disabled: false }, Validators.required],
      activityState: [{ value: '', disabled: false }, Validators.required],
      activityType: [{ value: '', disabled: false }, Validators.required],
      activityPriority: [{ value: '', disabled: false }, Validators.required],
      subject: [{ value: '', disabled: false }, Validators.required],
      agenda: [{ value: '', disabled: false }, Validators.required],
      // Not required: these record the outcome of the activity (summary/result/interest/next
      // steps/action points), unknown yet when scheduling — the backend DTO agrees, none of
      // them are in its required list.
      summary: [{ value: '', disabled: false }],
      result: [{ value: '', disabled: false }],
      interest: [{ value: '', disabled: false }],
      nextSteps: [{ value: '', disabled: false }],
      actionPoints: [{ value: '', disabled: false }],
    });

    this.getDropdownItems();
    this.resolveRoute();
  }

  private resolveRoute(): void {
    const explicitEdit = this.route.snapshot.url[0]?.path === 'update' || this.route.snapshot.url[0]?.path === 'add';
    this.route.params.subscribe(params => {
      const id = params['id'];
      if (id) {
        this.editId = id;
        this.isNew = false;
        this.mode = explicitEdit ? 'edit' : 'view';
        this.loadRecord(id);
      } else {
        this.isNew = true;
        this.mode = 'edit';
        this.loading = false;
      }
    });
  }

  private loadRecord(id: string): void {
    this.missingReason = null;
    this.record = null;
    if (!GUID_PATTERN.test(id)) {
      this.missingReason = 'This activity never reached the server, so it has no full record. '
        + 'Open it from the lead, contact or account it was logged on.';
      this.mode = 'view';
      this.loading = false;
      return;
    }
    this.loading = true;
    this.service.getById(id).subscribe({
      next: (value: any) => {
        this.loading = false;
        if (!value) {
          // getById answers null for a record the server does not have, or could not read.
          this.missingReason = 'This activity was not found on the server. It may have been deleted, or it could not be loaded.';
          this.mode = 'view';
          return;
        }
        this.record = value;
        this.patchForm(value);
        this.loadAccountName(value);
      },
      error: (error: any) => {
        this.loading = false;
        this.missingReason = extractApiErrorMessage(error, 'The activity could not be loaded.');
        this.mode = 'view';
      }
    });
  }

  /** A failure, in the server's words: `error.error` is an object, which the toast showed as "[object Object]". */
  private showError(summary: string, error: any, fallback: string): void {
    this.messageService.add({ severity: 'error', summary, detail: extractApiErrorMessage(error, fallback), life: 6000 });
  }

  private patchForm(value: any): void {
    this.form.patchValue({
      description: value?.description,
      arabicDescription: value?.arabicDescription,
      startDateTime: parseServerTimestamp(value?.startDateTime),
      endDateTime: parseServerTimestamp(value?.endDateTime),
      allDay: value?.allDay,
      nextIntermediateDate: parseServerTimestamp(value?.nextIntermediateDate),
      account: value?.accountId,
      activityState: value?.activityStateId,
      activityType: value?.activityTypeId,
      activityPriority: value?.activityPriorityId,
      subject: value?.subject,
      agenda: value?.agenda,
      summary: value?.summary,
      result: value?.result,
      interest: value?.interest,
      nextSteps: value?.nextSteps,
      actionPoints: value?.actionPoints,
    });
  }

  /** The account's name for the read view, by its id: the form's own account field searches the server. */
  private loadAccountName(record: any): void {
    this.accountName = '';
    if (record?.account || !record?.accountId) { return; }
    this.service.getAccountName(record.accountId).subscribe({
      next: name => { if (this.record === record) { this.accountName = name; } },
      error: (error: any) => this.showError('Account not loaded', error, 'The account could not be loaded.'),
    });
  }

  getDropdownItems(): void {
    this.service.getActivityState().subscribe({
      next: (res) => { this.activitiesState = res; },
      error: (error: any) => this.showError('Statuses not loaded', error, 'The activity statuses could not be loaded.'),
    });
    this.service.getActivityType().subscribe({
      next: (res) => { this.activitiesType = res; },
      error: (error: any) => this.showError('Types not loaded', error, 'The activity types could not be loaded.'),
    });
    this.service.getActivityPriority().subscribe({
      next: (res) => { this.activitiesPripority = res; },
      error: (error: any) => this.showError('Priorities not loaded', error, 'The activity priorities could not be loaded.'),
    });
  }

  // ── Read-view display helpers ────────────────────────────────────────
  private resolveLabel(options: DorpdownItem[], value: string | undefined): string {
    return options.find(o => o.value === value)?.label || '—';
  }
  get subjectDisplay(): string { return this.record?.subject || 'Untitled Activity'; }
  get typeLabel(): string { return this.record?.activityType || this.resolveLabel(this.activitiesType, this.record?.activityTypeId); }
  get stateLabel(): string { return this.record?.activityState || this.resolveLabel(this.activitiesState, this.record?.activityStateId); }
  get priorityLabel(): string { return this.record?.activityPriority || this.resolveLabel(this.activitiesPripority, this.record?.activityPriorityId); }
  get accountLabel(): string { return this.record?.account || this.accountName || '—'; }
  get accountId(): string | undefined { return this.record?.accountId; }
  get assignedToLabel(): string { return this.record?.assignedTo || this.record?.ownerName || this.record?.createdBy || '—'; }
  get isCompleted(): boolean { return /completed/i.test(this.stateLabel || ''); }

  /** Whether the signed-in user may change this meeting: whoever set it up, or a CRM administrator. */
  get canEdit(): boolean {
    if (this.isNew || !this.record) { return true; }
    const id = (v: any) => String((typeof v === 'object' ? v?.id : v) ?? '');
    return this.activityAccess.canManage({ assignedToId: id(this.record.assignedToId), createdById: id(this.record.createdBy) });
  }
  private readonly activityAccess = inject(ActivityAccessService);

  // ── Mode toggling ─────────────────────────────────────────────────
  startEdit(): void {
    if (this.missingReason) { return; }
    if (!this.canEdit) {
      this.messageService.add({ severity: 'warn', summary: 'Read only', detail: 'Only the assignee, whoever logged it, or a CRM administrator can change it.' });
      return;
    }
    this.mode = 'edit';
  }
  cancelEdit(): void {
    if (this.record) { this.patchForm(this.record); }
    this.mode = this.isNew ? 'edit' : 'view';
    if (this.isNew) { this.goBack(); }
  }

  onSave() {
    if (this.missingReason || !this.canEdit) { return; }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: 'Please fill Subject, Agenda, and all other required fields before saving.'
      });
      return;
    }

    const value = this.form.value;
    const data = {
      id: this.editId,
      description: value?.description,
      arabicDescription: value?.arabicDescription,
      startDateTime: value?.startDateTime,
      endDateTime: value?.endDateTime,
      allDay: value?.allDay,
      nextIntermediateDate: value?.nextIntermediateDate,
      accountId: value?.account,
      activityStateId: value?.activityState,
      activityTypeId: value?.activityType,
      activityPriorityId: value?.activityPriority,
      subject: value?.subject,
      agenda: value?.agenda,
      summary: value?.summary,
      result: value?.result,
      interest: value?.interest,
      nextSteps: value?.nextSteps,
      actionPoints: value?.actionPoints,
      code: 'string',
    };

    this.saving = true;
    if (this.isNew) {
      this.service.add(data).subscribe({
        next: () => {
          this.saving = false;
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Added Successfully' });
          this.goBack();
        },
        error: (error: any) => {
          this.saving = false;
          this.showError('Not created', error, 'The activity was not created.');
        }
      });
    } else {
      // UpdateActivityRequest replaces the whole record: onto the server's copy, so the fields
      // this form does not show (its code, its opportunity) are kept rather than cleared.
      const update = { ...(this.record ?? {}), ...data, code: codeForUpdate(this.record?.code || data.code) };
      this.service.edit(this.editId!, update).subscribe({
        next: (body: unknown) => {
          this.saving = false;
          try {
            unwrapEnvelope(body);
          } catch (err: any) {
            // The gateway answers a refusal with HTTP 200 and the error inside.
            this.messageService.add({ severity: 'error', summary: 'Not saved', detail: describeApiError(err) });
            return;
          }
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Updated Successfully' });
          this.record = update;
          this.mode = 'view';
        },
        error: (error: any) => {
          this.saving = false;
          this.showError('Not saved', error, 'The activity was not saved.');
        }
      });
    }
  }

  // ── Header toolbar actions ──────────────────────────────────────────
  markAsComplete(): void {
    if (!this.editId || !this.record || this.missingReason) { return; }
    const completedOpt = this.activitiesState.find(o => /completed/i.test(o.label));
    if (!completedOpt) {
      this.messageService.add({ severity: 'warn', summary: 'No Completed status', detail: 'Could not find a Completed activity status.' });
      return;
    }
    const data = {
      id: this.editId,
      description: this.record.description,
      arabicDescription: this.record.arabicDescription,
      startDateTime: this.record.startDateTime,
      endDateTime: this.record.endDateTime,
      allDay: this.record.allDay,
      nextIntermediateDate: this.record.nextIntermediateDate,
      accountId: this.record.accountId,
      activityStateId: completedOpt.value,
      activityTypeId: this.record.activityTypeId,
      activityPriorityId: this.record.activityPriorityId,
      subject: this.record.subject,
      agenda: this.record.agenda,
      summary: this.record.summary,
      result: this.record.result,
      interest: this.record.interest,
      nextSteps: this.record.nextSteps,
      actionPoints: this.record.actionPoints,
      // The request replaces the whole meeting: its code, opportunity and thread are sent as they are,
      // or the save set the code to "string" and took the meeting off its opportunity.
      code: codeForUpdate(this.record.code), opportunityId: this.record.opportunityId, parentTaskId: this.record.parentTaskId,
    };
    this.service.edit(this.editId, data).subscribe({
      next: (body: unknown) => {
        try {
          unwrapEnvelope(body);
        } catch (err: any) {
          // The gateway answers a refusal with HTTP 200 and the error inside.
          this.messageService.add({ severity: 'error', summary: 'Not completed', detail: describeApiError(err) });
          return;
        }
        this.record = { ...this.record, activityStateId: completedOpt.value, activityState: completedOpt.label };
        this.messageService.add({ severity: 'success', summary: 'Completed', detail: 'Activity marked as completed.', life: 2500 });
      },
      error: (error: any) => this.showError('Not completed', error, 'The activity was not marked as completed.'),
    });
  }

  confirmDelete(): void {
    if (!this.canEdit) {
      this.messageService.add({ severity: 'warn', summary: 'Read only', detail: 'Only the assignee, whoever logged it, or a CRM administrator can change it.' });
      return;
    }
    this.confirmationService.confirm({
      message: 'Are you sure you want to delete this activity? This action cannot be undone.',
      header: 'Delete Activity',
      icon: 'pi pi-exclamation-triangle',
      accept: () => this.deleteRecord(),
    });
  }

  private deleteRecord(): void {
    if (!this.editId) { return; }
    this.service.delete(this.editId).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Deleted', detail: 'Activity deleted.' });
        this.goBack();
      },
      error: (error: any) => this.showError('Not deleted', error, 'The activity was not deleted.'),
    });
  }

  // ── Create Follow-up Task / Event ────────────────────────────────────
  openFollowUpTask(): void {
    this.followUpTask = {
      subject: `Follow-up: ${this.subjectDisplay}`,
      dueDate: addBusinessDays(new Date(), 3),
      priority: this.record?.activityPriorityId || '',
    };
    this.showFollowUpTaskDialog = true;
  }

  saveFollowUpTask(): void {
    if (!this.followUpTask.subject.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Subject required', life: 3000 });
      return;
    }
    this.savingFollowUp = true;
    this.service.addTask({
      description: this.followUpTask.subject,
      deliveryDate: this.followUpTask.dueDate ? this.followUpTask.dueDate.toISOString() : undefined,
      taskPriorityId: this.followUpTask.priority,
    }).subscribe({
      next: () => {
        this.savingFollowUp = false;
        this.showFollowUpTaskDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Created', detail: 'Follow-up task created.', life: 2500 });
      },
      error: (error: any) => {
        this.savingFollowUp = false;
        this.showError('Follow-up not created', error, 'Could not create follow-up task.');
      },
    });
  }

  openFollowUpEvent(): void {
    this.followUpEvent = {
      subject: `Follow-up: ${this.subjectDisplay}`,
      startDateTime: addBusinessDays(new Date(), 3),
    };
    this.showFollowUpEventDialog = true;
  }

  saveFollowUpEvent(): void {
    if (!this.followUpEvent.subject.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Subject required', life: 3000 });
      return;
    }
    this.savingFollowUp = true;
    const when = this.followUpEvent.startDateTime ?? new Date();
    this.service.add({
      subject: this.followUpEvent.subject,
      description: this.followUpEvent.subject,
      arabicDescription: this.followUpEvent.subject,
      startDateTime: when,
      endDateTime: when,
      allDay: false,
      nextIntermediateDate: when,
      accountId: this.record?.accountId,
      activityStateId: this.activitiesState.find(o => /open/i.test(o.label))?.value ?? '',
      activityTypeId: this.record?.activityTypeId,
      activityPriorityId: '',
      agenda: '', summary: '', result: '', interest: '', nextSteps: '', actionPoints: '',
      code: 'string',
    }).subscribe({
      next: () => {
        this.savingFollowUp = false;
        this.showFollowUpEventDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Created', detail: 'Follow-up event created.', life: 2500 });
      },
      error: (error: any) => {
        this.savingFollowUp = false;
        this.showError('Follow-up not created', error, 'Could not create follow-up event.');
      },
    });
  }

  goBack() {
    this.router.navigate(['/crm/activities']);
  }
}
