import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

import { contactStatusOf } from './contact-status';

/** A contact's status as a coloured badge: Active green, Left Company orange, Inactive grey. */
@Component({
  selector: 'crm-contact-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `<span class="contact-status" [ngClass]="tone" [title]="reason || ''">{{ label }}</span>`,
  styles: [`
    .contact-status {
      display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600;
      line-height: 16px; white-space: nowrap; border: 1px solid transparent;
    }
    .active { color: var(--brand-success); background: var(--brand-success-tint); border-color: var(--brand-success-tint); }
    .inactive { color: var(--brand-text-secondary); background: var(--brand-surface-subtle); border-color: var(--brand-border); }
    .left { color: var(--brand-warning); background: #ffedd5; border-color: var(--brand-warning-tint); }
  `],
})
export class ContactStatusBadgeComponent {
  @Input() status: string | null | undefined;
  /** Shown on hover: why the contact is Inactive or Left Company. */
  @Input() reason: string | null | undefined;

  get label(): string { return contactStatusOf(this.status); }
  get tone(): string {
    const status = contactStatusOf(this.status);
    return status === 'Active' ? 'active' : status === 'Inactive' ? 'inactive' : 'left';
  }
}
