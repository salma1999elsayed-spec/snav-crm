import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild, inject } from '@angular/core';

import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { currentUserId, userDisplayName } from '../../shared/user-display.util';
import { AccountsService, accountFeedAvailable, extractApiErrorMessage } from '../accounts.service';
import { FeedPost, FeedSegment, feedFromDto, feedSegments } from './account-feed.models';
import { CrmFeedComposerComponent } from './crm-feed-composer.component';
import { CrmDatePipe, CrmTimeAgoPipe } from '../../shared/crm-date.pipe';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';

/**
 * An account's Updates: internal collaboration about it (a collaboration feed). Posts and comments
 * are saved on the server first, with their author and time, and every user who opens the account
 * sees them; @mentioned users are notified by the server. Nothing is kept on this device.
 */
@Component({
  selector: 'crm-account-feed',
  standalone: true,
  imports: [CrmDatePipe, CrmTimeAgoPipe, CommonModule, CrmFeedComposerComponent, CrmDescriptionComponent],
  templateUrl: './crm-account-feed.component.html',
  styleUrls: ['./crm-account-feed.component.scss'],
})
export class CrmAccountFeedComponent implements OnInit, OnChanges {
  @Input() accountId = '';
  /** The feed the server sent with the account (AccountResponse updates). */
  @Input() updates: unknown = [];
  /** The account as the server returned it after a post, with its feed. */
  @Output() accountChanged = new EventEmitter<any>();

  @ViewChild('postComposer') postComposer?: CrmFeedComposerComponent;

  posts: FeedPost[] = [];
  users: CrmUser[] = [];
  /** The posts whose comment box is open. */
  replying = new Set<string>();
  /** What is being saved: 'post', or the id of the post a comment is for. */
  saving: string | null = null;
  error = '';
  /** Whether the gateway takes Account Updates (accountFeedAvailable). */
  available = accountFeedAvailable();

  private readonly accounts = inject(AccountsService);
  private readonly crmUsers = inject(CrmUsersService);

  ngOnInit(): void {
    this.crmUsers.users().subscribe(list => this.users = list);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['updates']) { this.posts = feedFromDto(this.updates); }
  }

  get canPost(): boolean { return this.available && !!this.accountId; }

  /** Why posting is not offered, when it is not. */
  get unavailableReason(): string {
    if (!this.available) {
      return 'Updates cannot be posted yet: the API gateway does not take Account Updates. They will be saved on the server once it does.';
    }
    return '';
  }

  author(userId: string): string {
    return this.users.find(u => u.id.toLowerCase() === (userId || '').toLowerCase())?.name || userDisplayName(userId) || 'Unknown user';
  }

  initial(userId: string): string { return (this.author(userId) || '?')[0].toUpperCase(); }

  isMine(userId: string): boolean { return !!userId && userId.toLowerCase() === currentUserId().toLowerCase(); }

  segments(text: string): FeedSegment[] { return feedSegments(text); }

  trackById(_: number, item: { id: string }): string { return item.id; }

  toggleReply(post: FeedPost): void {
    if (this.replying.has(post.id)) { this.replying.delete(post.id); } else { this.replying.add(post.id); }
  }

  post(content: string): void { this.save(content, null); }

  comment(post: FeedPost, content: string): void { this.save(content, post.id); }

  /** Saved on the server first: it shows once the server has it, with the server's feed. */
  private save(content: string, updateId: string | null): void {
    if (!this.canPost || this.saving) { return; }
    this.saving = updateId ?? 'post';
    this.error = '';
    this.accounts.postFeed(this.accountId, content, updateId).subscribe({
      next: account => {
        this.saving = null;
        this.posts = feedFromDto(account?.updates);
        // The comment shows under its post, and its box closes; a post empties the box above.
        if (updateId) { this.replying.delete(updateId); } else { this.postComposer?.clear(); }
        this.accountChanged.emit(account);
      },
      error: err => {
        this.saving = null;
        this.error = feedError(err);
      },
    });
  }
}

/** Why an update or comment was not saved, in words for the feed. */
export function feedError(err: any): string {
  const status = err?.status;
  if (status === 404 || status === 405) { return 'The API gateway has no route for Account Updates. Nothing was saved.'; }
  if (status === 403) { return 'You do not have permission to post on this account (CRM.Accounts.Update). Nothing was saved.'; }
  if (status === 0) { return 'The server could not be reached. Nothing was saved; try again.'; }
  return extractApiErrorMessage(err, 'The update was not saved.');
}
