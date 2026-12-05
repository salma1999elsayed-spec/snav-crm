import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CrmUser } from '../../shared/crm-users.service';
import { withMentionMarkup } from './account-feed.models';

/** The longest "@name" typed before a suggestion list stops searching. */
const MENTION_QUERY = /(^|\s)@([^\s@\]\[()][^@\]\[()\n]{0,40})?$/;

/**
 * A text box for an account update or a comment, with @mentions: typing "@" and part of a name
 * lists the matching users, and the one picked is sent as a mention the server reads.
 */
@Component({
  selector: 'crm-feed-composer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="fc-wrap">
      <textarea #box class="fc-text" [rows]="rows" [placeholder]="placeholder" [(ngModel)]="text" [disabled]="disabled"
        [attr.aria-label]="placeholder" (input)="onInput()" (keydown)="onKeydown($event)" (blur)="closeSoon()"></textarea>
      <ul *ngIf="suggestions.length" class="fc-suggest" role="listbox" aria-label="Mention a user">
        <li *ngFor="let u of suggestions; let i = index" role="option" [class.active]="i === active" [attr.aria-selected]="i === active"
          (mousedown)="$event.preventDefault(); pick(u)">
          <span class="fc-avatar">{{ (u.name || '?')[0].toUpperCase() }}</span>
          <span class="fc-name">{{ u.name }}</span>
          <small *ngIf="u.email" class="fc-email">{{ u.email }}</small>
        </li>
      </ul>
      <div class="fc-footer">
        <small class="fc-hint">Type <strong>&#64;</strong> to mention a teammate</small>
        <button type="button" class="fc-submit" [disabled]="disabled || saving || !text.trim()" (click)="submit()">
          <i *ngIf="saving" class="pi pi-spin pi-spinner"></i>{{ saving ? ' Posting…' : label }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .fc-wrap { position: relative; }
    .fc-text { width: 100%; border: 1px solid var(--brand-border); border-radius: 6px; padding: 8px 10px; font-size: 13px; resize: vertical; min-height: 0; }
    .fc-text:focus { outline: none; border-color: var(--brand-primary); box-shadow: 0 0 0 1px var(--brand-primary); }
    .fc-suggest { position: absolute; z-index: 20; left: 0; right: 0; max-height: 220px; overflow-y: auto; margin: 2px 0 0; padding: 4px 0;
      list-style: none; background: #fff; border: 1px solid var(--brand-border); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,.12); }
    .fc-suggest li { display: flex; align-items: center; gap: 8px; padding: 6px 10px; cursor: pointer; font-size: 13px; }
    .fc-suggest li.active, .fc-suggest li:hover { background: var(--brand-primary-tint); }
    .fc-avatar { width: 22px; height: 22px; border-radius: 50%; background: var(--brand-primary); color: #fff; font-size: 11px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; }
    .fc-name { font-weight: 600; color: var(--brand-text); }
    .fc-email { color: var(--brand-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fc-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; }
    .fc-hint { color: var(--brand-text-secondary); font-size: 11px; }
    .fc-submit { border: 1px solid var(--brand-primary); background: var(--brand-primary); color: #fff; border-radius: 16px; padding: 4px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .fc-submit[disabled] { opacity: .5; cursor: not-allowed; }
  `],
})
export class CrmFeedComposerComponent {
  @Input() users: CrmUser[] = [];
  @Input() placeholder = 'Share an update...';
  @Input() label = 'Share';
  @Input() rows = 3;
  @Input() disabled = false;
  @Input() saving = false;
  /** The text to save, with each mention written out (@[Name](userId)). */
  @Output() posted = new EventEmitter<string>();

  @ViewChild('box') box?: ElementRef<HTMLTextAreaElement>;

  text = '';
  suggestions: CrmUser[] = [];
  active = 0;
  /** The users picked from the list, by the name inserted for each. */
  private picked: { name: string; userId: string }[] = [];
  private query: { start: number; end: number } | null = null;

  onInput(): void {
    const el = this.box?.nativeElement;
    const caret = el?.selectionStart ?? this.text.length;
    const before = this.text.slice(0, caret);
    const m = MENTION_QUERY.exec(before);
    if (!m) { this.close(); return; }
    const typed = (m[2] || '').toLowerCase();
    this.query = { start: caret - typed.length - 1, end: caret };
    this.suggestions = this.users
      .filter(u => !typed || u.name.toLowerCase().includes(typed) || (u.email || '').toLowerCase().includes(typed))
      .slice(0, 8);
    this.active = 0;
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.suggestions.length) {
      // Ctrl/Cmd + Enter posts.
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); this.submit(); }
      return;
    }
    if (event.key === 'ArrowDown') { event.preventDefault(); this.active = (this.active + 1) % this.suggestions.length; }
    else if (event.key === 'ArrowUp') { event.preventDefault(); this.active = (this.active - 1 + this.suggestions.length) % this.suggestions.length; }
    else if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); this.pick(this.suggestions[this.active]); }
    else if (event.key === 'Escape') { this.close(); }
  }

  /** Puts "@Name " where "@..." was typed, and remembers who it is. */
  pick(user: CrmUser): void {
    if (!this.query) { return; }
    const insert = `@${user.name} `;
    this.text = this.text.slice(0, this.query.start) + insert + this.text.slice(this.query.end);
    this.picked.push({ name: user.name, userId: user.id });
    const caret = this.query.start + insert.length;
    this.close();
    setTimeout(() => {
      const el = this.box?.nativeElement;
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
    });
  }

  submit(): void {
    const text = this.text.trim();
    if (!text || this.disabled || this.saving) { return; }
    this.posted.emit(withMentionMarkup(text, this.picked));
  }

  /** Empties the box once the server has the post. */
  clear(): void {
    this.text = '';
    this.picked = [];
    this.close();
  }

  closeSoon(): void { setTimeout(() => this.close(), 150); }

  private close(): void {
    this.suggestions = [];
    this.query = null;
  }
}
