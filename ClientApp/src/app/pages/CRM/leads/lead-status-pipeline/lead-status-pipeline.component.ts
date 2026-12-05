import { CommonModule } from '@angular/common';
import { isReadyToConvert, leadPhase, leadStatusLabel, openLeadStatuses } from '../lead-status-workflow';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, Directive, ElementRef, Input, NgZone,
  OnDestroy, OnInit,
} from '@angular/core';

/**
 * A lead's status bar in miniature — the same stages as the bar on the lead's own page — shown
 * while the mouse rests on its row in the Leads list.
 *
 *   <tr *ngFor="let lead of rows" [crmLeadPipelineHover]="lead" [pipelinePopover]="pipeline">
 *     ... <td data-pipeline-anchor>{{ lead.status }}</td> ...
 *   </tr>
 *   <crm-lead-status-popover #pipeline [statuses]="tenantStatuses"></crm-lead-status-popover>
 *
 * The page holds one popover for the whole table and each row only points at it, so a page of
 * rows costs one hidden element. The row listeners run outside Angular, so moving the mouse
 * across the table never re-checks the table itself: only this popover redraws, and only when
 * the lead under the mouse changes.
 */

type StepState = 'done' | 'current' | 'todo' | 'lost';

interface PipelineStep {
  value: string;
  label: string;
}

/** The closing step, after the open ones: Converted, or the Unqualified status of a lead closed that way. */
const CLOSED = '__closed__';
const DEFAULT_STATUSES = ['New', 'Contacted', 'Nurturing', 'Unqualified', 'Qualified'];

const SHOW_DELAY_MS = 250;
const HIDE_DELAY_MS = 80;

@Component({
  selector: 'crm-lead-status-popover',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="lead" class="lsp" role="tooltip" [class.lsp-above]="above"
      [style.top.px]="top" [style.left.px]="left">
      <div class="lsp-head">
        <span class="lsp-name">{{ name }}</span>
        <span class="lsp-status" [ngClass]="'lsp-status-' + headState">{{ currentLabel }}</span>
      </div>
      <div class="lsp-track">
        <div *ngFor="let step of steps; let i = index; trackBy: trackByValue" class="lsp-step"
          [ngClass]="'lsp-' + states[i]">
          <i *ngIf="states[i] === 'done'" class="pi pi-check"></i>
          <i *ngIf="states[i] === 'lost'" class="pi pi-times"></i>
          <span>{{ step.label }}</span>
        </div>
      </div>
      <div *ngIf="offTrack" class="lsp-note">
        <i class="pi pi-info-circle"></i> "{{ lead.status }}" is not one of the stages above.
      </div>
    </div>
  `,
  styles: [`
    :host { position: fixed; top: 0; left: 0; z-index: 1100; pointer-events: none; }
    .lsp { position: fixed; width: max-content; max-width: min(560px, calc(100vw - 16px));
      background: #fff; border: 1px solid var(--brand-border); border-radius: 8px; padding: 10px 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, .14); animation: lsp-in .12s ease-out; }
    @keyframes lsp-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
    .lsp-above { animation-name: lsp-in-above; }
    @keyframes lsp-in-above { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    .lsp-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
    .lsp-name { font-size: 12px; font-weight: 700; color: var(--brand-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lsp-status { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 10px; white-space: nowrap;
      background: var(--brand-primary-tint); color: var(--brand-primary); }
    .lsp-status-done { background: var(--brand-success-tint); color: var(--brand-success); }
    .lsp-status-lost { background: var(--brand-danger-tint); color: var(--brand-danger); }
    .lsp-status-todo { background: var(--brand-surface-subtle); color: #555; }
    .lsp-track { display: flex; height: 26px; }
    .lsp-step { display: flex; align-items: center; justify-content: center; gap: 4px; flex: 1 1 0;
      min-width: 84px; padding: 0 14px 0 18px; margin-right: 3px; font-size: 11px; font-weight: 600;
      white-space: nowrap; background: var(--brand-surface-subtle); color: var(--brand-text-secondary);
      clip-path: polygon(calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%, 0 0); }
    .lsp-step:first-child { padding-left: 10px;
      clip-path: polygon(calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 0 0); }
    .lsp-step:last-child { margin-right: 0; }
    .lsp-step .pi { font-size: 9px; }
    .lsp-done { background: var(--brand-success); color: #fff; }
    .lsp-current { background: var(--brand-primary); color: #fff; }
    .lsp-lost { background: var(--brand-danger); color: #fff; }
    .lsp-note { margin-top: 6px; font-size: 11px; color: var(--brand-text-secondary); }
  `],
})
export class LeadStatusPopoverComponent implements OnDestroy {
  /** The tenant's lead statuses, in its own order. "--None--" and empty entries are ignored. */
  @Input() set statuses(value: readonly (string | null | undefined)[] | null | undefined) {
    const names = (value || []).map(v => (v || '').trim()).filter(Boolean);
    this.buildSteps(names.length ? names : DEFAULT_STATUSES);
  }

  steps: PipelineStep[] = [];
  states: StepState[] = [];
  lead: any = null;
  name = '';
  currentLabel = '';
  headState: StepState = 'current';
  offTrack = false;
  top = 0;
  left = 0;
  above = false;

  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onScroll = () => this.hideNow();

  constructor(private cdr: ChangeDetectorRef, private zone: NgZone) {
    this.buildSteps(DEFAULT_STATUSES);
  }

  /** Called by a row on mouseenter, outside Angular. */
  scheduleShow(lead: any, anchor: HTMLElement, pointerX: number): void {
    this.clearTimers();
    if (this.lead === lead) { return; }
    // Moving from one row straight to the next swaps at once; only the first one waits, so a
    // pass across the table on the way somewhere else does not flash a popover per row.
    const delay = this.lead ? 0 : SHOW_DELAY_MS;
    this.showTimer = setTimeout(() => this.show(lead, anchor, pointerX), delay);
  }

  /** Called by a row on mouseleave, outside Angular. */
  scheduleHide(): void {
    if (this.showTimer) { clearTimeout(this.showTimer); this.showTimer = null; }
    if (!this.lead || this.hideTimer) { return; }
    this.hideTimer = setTimeout(() => this.hideNow(), HIDE_DELAY_MS);
  }

  ngOnDestroy(): void {
    this.clearTimers();
    window.removeEventListener('scroll', this.onScroll, true);
  }

  trackByValue(_: number, step: PipelineStep): string { return step.value; }

  private show(lead: any, anchor: HTMLElement, pointerX: number): void {
    this.showTimer = null;
    if (!anchor.isConnected) { return; }
    const wasHidden = !this.lead;
    this.lead = lead;
    this.name = [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.name || lead.company || 'Lead';
    this.computeStates(lead);
    this.place(anchor, pointerX);
    this.cdr.detectChanges();
    if (wasHidden) {
      this.zone.runOutsideAngular(() => window.addEventListener('scroll', this.onScroll, true));
    }
  }

  private hideNow(): void {
    this.clearTimers();
    if (!this.lead) { return; }
    this.lead = null;
    window.removeEventListener('scroll', this.onScroll, true);
    this.cdr.detectChanges();
  }

  /** Below the row, starting near the mouse; above it when the row is close to the bottom. */
  private place(anchor: HTMLElement, pointerX: number): void {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(560, window.innerWidth - 16, Math.max(this.steps.length * 98, 280));
    const height = 84;
    this.above = rect.bottom + height + 8 > window.innerHeight && rect.top - height - 8 > 0;
    this.top = this.above ? rect.top - height - 6 : rect.bottom + 6;
    this.left = Math.max(8, Math.min(pointerX - 40, window.innerWidth - width - 8));
  }

  /**
   * The same reading as the lead page's path (lead-status-workflow): a converted lead has every
   * step done; an unqualified one has the closing step lost and nothing done before it;
   * otherwise the open steps before the current one are done.
   */
  private computeStates(lead: any): void {
    const phase = leadPhase(lead);
    const status = String(lead.status || '').trim().toLowerCase();
    const current = this.steps.findIndex(s => s.value !== CLOSED && s.value.toLowerCase() === status);
    const ready = isReadyToConvert(lead);

    this.offTrack = (phase === 'new' || phase === 'working') && !ready && current < 0 && !!status;
    this.states = this.steps.map((step, i): StepState => {
      const closed = step.value === CLOSED;
      if (phase === 'converted') { return 'done'; }
      if (phase === 'unqualified') { return closed ? 'lost' : 'todo'; }
      if (ready) { return closed ? 'current' : 'done'; }
      if (closed || current < 0) { return 'todo'; }
      return i < current ? 'done' : i === current ? 'current' : 'todo';
    });
    // The closing step names how the lead closed.
    this.steps = this.steps.map(step => step.value === CLOSED
      ? { ...step, label: phase === 'unqualified' ? (lead.status || 'Unqualified') : 'Converted' }
      : step);
    this.headState = phase === 'converted' ? 'done' : phase === 'unqualified' ? 'lost' : current < 0 && !ready ? 'todo' : 'current';
    this.currentLabel = leadStatusLabel(lead);
  }

  /** The open statuses in lifecycle order, then the closing step. */
  private buildSteps(names: string[]): void {
    this.steps = [
      ...openLeadStatuses(names).map(value => ({ value, label: value })),
      { value: CLOSED, label: 'Converted' },
    ];
    if (this.lead) { this.computeStates(this.lead); }
  }

  private clearTimers(): void {
    if (this.showTimer) { clearTimeout(this.showTimer); this.showTimer = null; }
    if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
  }
}

/**
 * Puts a row in charge of the shared popover. The popover is anchored to the row's
 * `[data-pipeline-anchor]` cell when it has one, and to the row otherwise.
 */
@Directive({
  selector: '[crmLeadPipelineHover]',
  standalone: true,
})
export class LeadPipelineHoverDirective implements OnInit, OnDestroy {
  @Input('crmLeadPipelineHover') lead: any;
  @Input() pipelinePopover: LeadStatusPopoverComponent | null = null;

  private readonly onEnter = (event: MouseEvent) => {
    if (!this.pipelinePopover || !this.lead) { return; }
    const row = this.host.nativeElement;
    const anchor = row.querySelector<HTMLElement>('[data-pipeline-anchor]') || row;
    this.pipelinePopover.scheduleShow(this.lead, anchor, event.clientX);
  };
  private readonly onLeave = () => this.pipelinePopover?.scheduleHide();

  constructor(private host: ElementRef<HTMLElement>, private zone: NgZone) {}

  ngOnInit(): void {
    // Outside Angular: a mouse crossing the table must not set off change detection per row.
    this.zone.runOutsideAngular(() => {
      this.host.nativeElement.addEventListener('mouseenter', this.onEnter);
      this.host.nativeElement.addEventListener('mouseleave', this.onLeave);
    });
  }

  ngOnDestroy(): void {
    this.host.nativeElement.removeEventListener('mouseenter', this.onEnter);
    this.host.nativeElement.removeEventListener('mouseleave', this.onLeave);
    this.pipelinePopover?.scheduleHide();
  }
}
