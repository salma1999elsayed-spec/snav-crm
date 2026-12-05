import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CheckboxModule } from 'primeng/checkbox';

import { ConvertAccountChoice, DUPLICATE_ACCOUNT_CONFIRMATION, accountPlace } from '../lead-account-match';

/**
 * The accounts a converting lead's company may already be, under "Create New Account" in both
 * Convert dialogs (the lead's page and the leads list) as the standard duplicate rule asks for
 * them: two explicit choices.
 * - Attach to Existing Account (recommended): each match, with what it matched on and what tells
 *   namesakes apart (phone, website, billing address, owner). Attaching links the contact and the
 *   opportunity to it, and no account is created.
 * - Create New Account: only once the user confirms it is a separate company.
 * Nothing shows while there is no match.
 */
@Component({
  selector: 'crm-convert-account-matches',
  standalone: true,
  imports: [CommonModule, FormsModule, CheckboxModule],
  template: `
    <div *ngIf="matches.length" class="dup" role="alert">
      <div class="dup-title">
        <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
        {{ matches.length === 1 ? 'This account may already exist' : matches.length + ' matching accounts may already exist' }}
      </div>

      <div class="dup-choice">
        <div class="dup-choice-head">
          <span class="dup-step">1</span> Attach to Existing Account <span class="dup-recommended">Recommended</span>
        </div>
        <p class="dup-hint">The contact and the opportunity are linked to it, and no new account is created.</p>
        <div class="dup-card" *ngFor="let a of matches; trackBy: trackById">
          <div class="dup-main">
            <span class="dup-name">
              <i class="pi pi-building" aria-hidden="true"></i>{{ a.name }}
              <span *ngIf="a.matchedOn?.length" class="dup-why">Matched on {{ a.matchedOn!.join(' · ') }}</span>
            </span>
            <span class="dup-meta">
              <span><b>Phone</b> {{ a.phone || '—' }}</span>
              <span><b>Website</b> {{ a.website || '—' }}</span>
              <span><b>Owner</b> {{ a.owner || '—' }}</span>
              <span *ngIf="a.code"><b>Code</b> {{ a.code }}</span>
              <span class="dup-address"><b>Billing Address</b> {{ a.billingAddress || place(a) || '—' }}</span>
            </span>
          </div>
          <button type="button" class="dup-use" [attr.aria-label]="'Attach to ' + a.name" (click)="use.emit(a)">Attach to this account</button>
        </div>
      </div>

      <div class="dup-choice">
        <div class="dup-choice-head"><span class="dup-step">2</span> Create New Account</div>
        <label class="dup-confirm">
          <p-checkbox [binary]="true" [ngModel]="confirmed" (ngModelChange)="confirmedChange.emit($event)"
            inputId="convert-dup-confirm"></p-checkbox>
          <span>{{ confirmation }}</span>
        </label>
      </div>
      <small *ngIf="showError && !confirmed" class="dup-error">
        Attach the lead to one of these accounts, or confirm that this is a separate account to create a new one.
      </small>
    </div>
  `,
  styles: [`
    .dup {
      margin-top: 8px;
      padding: 10px 12px;
      font-size: 12px;
      background: var(--brand-warning-tint);
      border: 1px solid var(--brand-warning-tint);
      border-radius: 6px;
    }
    .dup-title { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--brand-warning); margin-bottom: 8px; }
    .dup-choice + .dup-choice { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--brand-warning-tint); }
    .dup-choice-head { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--brand-text); margin-bottom: 4px; }
    .dup-step {
      display: inline-flex; align-items: center; justify-content: center;
      width: 18px; height: 18px; border-radius: 50%; background: var(--brand-warning); color: #fff; font-size: 11px;
    }
    .dup-recommended { padding: 1px 6px; border-radius: 10px; background: #e3f3e6; color: var(--brand-success); font-size: 11px; font-weight: 600; }
    .dup-hint { margin: 0 0 6px; color: var(--brand-text-secondary); }
    .dup-why { margin-left: 6px; padding: 1px 6px; border-radius: 10px; background: #fef1e2; color: var(--brand-warning); font-size: 11px; font-weight: 600; }
    .dup-address { flex-basis: 100%; }
    .dup-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      margin-bottom: 6px;
      background: #fff;
      border: 1px solid #fde3c4;
      border-radius: 4px;
    }
    .dup-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .dup-name { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--brand-text); }
    .dup-name i { color: var(--brand-primary); }
    .dup-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--brand-text-secondary); }
    .dup-meta b { font-weight: 600; color: var(--brand-text-secondary); margin-right: 2px; }
    .dup-use {
      flex-shrink: 0;
      border: 1px solid var(--brand-primary);
      background: #fff;
      color: var(--brand-primary);
      border-radius: 4px;
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .dup-use:hover { background: var(--brand-surface-hover); }
    .dup-confirm { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--brand-text); cursor: pointer; }
    .dup-error { display: block; margin-top: 4px; color: var(--brand-danger); }
  `],
})
export class ConvertAccountMatchesComponent {
  @Input() matches: ConvertAccountChoice[] = [];
  @Input() confirmed = false;
  /** After a Convert click: says what is still needed while the box is unchecked. */
  @Input() showError = false;
  @Output() confirmedChange = new EventEmitter<boolean>();
  @Output() use = new EventEmitter<ConvertAccountChoice>();

  readonly confirmation = DUPLICATE_ACCOUNT_CONFIRMATION;
  readonly place = accountPlace;

  trackById(_: number, a: ConvertAccountChoice): string { return a.id; }
}
