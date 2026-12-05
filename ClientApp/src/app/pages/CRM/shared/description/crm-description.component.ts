import { CommonModule } from '@angular/common';
import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, NgZone, OnChanges,
  OnDestroy, ViewChild, ViewEncapsulation, booleanAttribute,
} from '@angular/core';

/** The longest text a folded field's tooltip shows; Show more has the rest. */
const TOOLTIP_MAX = 1000;

/**
 * A description (or any multi-line text) on a record page: wraps long words, keeps the line breaks
 * it was typed with, and folds to `lines` lines with Show more / Show less when it runs longer.
 * While folded, hovering it shows the whole text as a tooltip.
 *
 *   <crm-description [text]="accountData?.description"></crm-description>
 *
 * Text with links or mentions in it is projected instead, with `rich`:
 *
 *   <crm-description rich><a ...>...</a> ...</crm-description>
 *
 * The `.crm-description-field` class it sets is global (no encapsulation), so a page can also put
 * it on its own element for the wrapping alone.
 */
@Component({
  selector: 'crm-description',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div #body class="crm-description-field" [class.crm-description-field--clamped]="!expanded"
      [style.--crm-description-lines]="lines" [attr.dir]="dir" [attr.title]="expanded ? null : tooltip"><ng-container *ngIf="rich; else plain"><ng-content></ng-content></ng-container><ng-template #plain>{{ shown }}</ng-template></div>
    <button *ngIf="overflowing || expanded" type="button" class="crm-description-toggle"
      [attr.aria-expanded]="expanded" (click)="toggle($event)">{{ expanded ? 'Show less' : 'Show more' }}</button>
  `,
  styles: [`
    crm-description { display: block; min-width: 0; }
    .crm-description-field {
      white-space: pre-line;
      word-break: break-word;
      overflow-wrap: anywhere;
      line-height: 1.5;
    }
    .crm-description-field--clamped {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: var(--crm-description-lines, 3);
      line-clamp: var(--crm-description-lines, 3);
      overflow: hidden;
    }
    .crm-description-toggle {
      margin-top: 2px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--brand-primary);
      font-size: 12px;
      line-height: 1.5;
      cursor: pointer;
    }
    .crm-description-toggle:hover, .crm-description-toggle:focus-visible { text-decoration: underline; }
  `],
})
export class CrmDescriptionComponent implements AfterViewInit, OnChanges, OnDestroy {
  /** The text; blank shows `placeholder`. */
  @Input() text: string | null | undefined;
  /** Shown when there is no text. */
  @Input() placeholder = '—';
  /** How many lines show before Show more. */
  @Input() lines = 3;
  @Input() dir: 'ltr' | 'rtl' | 'auto' | null = null;
  /** The text is the projected content (links, mentions), not `text`. */
  @Input({ transform: booleanAttribute }) rich = false;

  @ViewChild('body', { static: true }) body!: ElementRef<HTMLElement>;

  expanded = false;
  overflowing = false;
  /** The whole text, on hover while folded and cut off. */
  tooltip: string | null = null;
  private resize?: ResizeObserver;
  private mutations?: MutationObserver;

  constructor(private cdr: ChangeDetectorRef, private zone: NgZone) { }

  get hasText(): boolean { return !!this.fullText; }
  get shown(): string { return this.hasText ? (this.text as string).trim() : this.placeholder; }

  /** What the field says, typed or projected. */
  private get fullText(): string {
    return (this.rich ? this.body?.nativeElement.textContent : this.text)?.trim() ?? '';
  }

  ngOnChanges(): void {
    // New text starts folded again; measure once it is painted.
    this.expanded = false;
    queueMicrotask(() => this.measure());
  }

  ngAfterViewInit(): void {
    this.measure();
    this.zone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.resize = new ResizeObserver(() => this.measure());
        this.resize.observe(this.body.nativeElement);
      }
      // Projected text can change without the field changing size.
      if (this.rich && typeof MutationObserver !== 'undefined') {
        this.mutations = new MutationObserver(() => this.measure());
        this.mutations.observe(this.body.nativeElement, { childList: true, subtree: true, characterData: true });
      }
    });
  }

  ngOnDestroy(): void {
    this.resize?.disconnect();
    this.mutations?.disconnect();
  }

  toggle(event: Event): void {
    event.stopPropagation();
    this.expanded = !this.expanded;
    this.cdr.markForCheck();
  }

  /** Whether the folded text hides any of it (only measurable while folded). */
  private measure(): void {
    if (this.expanded) { return; }
    const el = this.body?.nativeElement;
    const full = this.fullText;
    const overflowing = !!el && !!full && el.scrollHeight > el.clientHeight + 1;
    const tooltip = overflowing ? (full.length > TOOLTIP_MAX ? full.slice(0, TOOLTIP_MAX).trimEnd() + '…' : full) : null;
    if (overflowing !== this.overflowing || tooltip !== this.tooltip) {
      this.zone.run(() => { this.overflowing = overflowing; this.tooltip = tooltip; this.cdr.markForCheck(); });
    }
  }
}
