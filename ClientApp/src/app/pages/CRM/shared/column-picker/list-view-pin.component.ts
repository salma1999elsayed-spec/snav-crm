import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';

import { ListViewController } from '../list-view-controller';

/**
 * The pin next to a list's title: pins the view on screen (a saved view, or the page's built-in one named
 * `builtInName`) as the user's default for this record type, or unpins it. Only the user's own default changes.
 */
@Component({
  selector: 'crm-list-view-pin',
  standalone: true,
  imports: [CommonModule, TooltipModule],
  template: `
    <button type="button" class="crm-list-view-pin" [class.is-pinned]="pinned" [disabled]="views.saving"
      [attr.aria-pressed]="pinned" [attr.aria-label]="pinned ? 'Unpin default view' : 'Pin as my default view'"
      [pTooltip]="pinned ? 'Your default view. Click to unpin.' : 'Pin as my default view'" tooltipPosition="bottom"
      (click)="toggle($event)" data-test="list-view-pin">
      <i class="pi pi-thumbtack"></i>
    </button>
  `,
  styles: [`
    .crm-list-view-pin {
      display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px;
      margin-left: .25rem; border: 1px solid transparent; border-radius: 50%; background: transparent;
      color: var(--brand-text-muted); cursor: pointer; transition: background .15s, color .15s;
    }
    .crm-list-view-pin:hover:not(:disabled) { background: var(--brand-surface-hover); color: var(--brand-primary); }
    .crm-list-view-pin:focus-visible { outline: 2px solid var(--brand-focus-ring); outline-offset: 1px; }
    .crm-list-view-pin.is-pinned { background: var(--brand-gold-tint); border-color: var(--brand-gold); color: var(--brand-gold-deep); }
    .crm-list-view-pin.is-pinned i { transform: rotate(-45deg); }
    .crm-list-view-pin:disabled { opacity: .5; cursor: default; }
    .crm-list-view-pin i { font-size: 13px; transition: transform .15s; }
  `],
})
export class ListViewPinComponent {
  @Input({ required: true }) views!: ListViewController;
  /** The page's built-in view on screen when no saved view is selected. */
  @Input({ required: true }) builtInName!: string;
  /** How the view on screen is named to the user. */
  @Input() label = '';

  get pinned(): boolean {
    return this.views.isPinned(this.builtInName);
  }

  toggle(event: Event): void {
    // The pin sits inside the clickable title that opens the view picker.
    event.stopPropagation();
    this.views.togglePin(this.builtInName, this.label);
  }
}
