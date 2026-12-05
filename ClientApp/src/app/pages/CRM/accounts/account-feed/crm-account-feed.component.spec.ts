import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';

import { CrmUsersService } from '../../shared/crm-users.service';
import { AccountsService } from '../accounts.service';
import { feedFromDto, feedSegments, mentionedUserIds, withMentionMarkup } from './account-feed.models';
import { CrmAccountFeedComponent } from './crm-account-feed.component';
import { CrmFeedComposerComponent } from './crm-feed-composer.component';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const MONA = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const OMAR = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const USERS = [{ id: MONA, name: 'Mona Adel', email: 'mona@example.org' }, { id: OMAR, name: 'Omar Saleh', email: 'omar@example.org' }];

describe('Account feed mentions', () => {
  it('writes each picked @Name as a mention the server reads, and leaves out a deleted one', () => {
    const text = withMentionMarkup('Hi @Mona Adel, can you call them?', [
      { name: 'Mona Adel', userId: MONA }, { name: 'Omar Saleh', userId: OMAR },
    ]);
    expect(text).toBe(`Hi @[Mona Adel](${MONA}), can you call them?`);
    expect(mentionedUserIds(text)).toEqual([MONA]);
  });

  it('shows a post in pieces, each mention on its own', () => {
    expect(feedSegments(`Thanks @[Omar Saleh](${OMAR}) and team`)).toEqual([
      { kind: 'text', text: 'Thanks ' },
      { kind: 'mention', name: 'Omar Saleh', userId: OMAR },
      { kind: 'text', text: ' and team' },
    ]);
  });

  it('reads the server\'s feed newest first, each post with its comments oldest first', () => {
    const feed = feedFromDto([
      { id: 'p1', userId: MONA, content: 'Old', createdAt: '2026-10-18T10:00:00Z', comments: [] },
      { id: 'p2', userId: OMAR, content: 'New', createdAt: '2026-10-20T10:00:00Z', comments: [
        { id: 'c2', updateId: 'p2', userId: MONA, commentText: 'Second', createdAt: '2026-10-20T12:00:00Z' },
        { id: 'c1', updateId: 'p2', userId: MONA, commentText: 'First', createdAt: '2026-10-20T11:00:00Z' },
      ] },
    ]);
    expect(feed.map(p => p.id)).toEqual(['p2', 'p1']);
    expect(feed[0].comments.map(c => c.text)).toEqual(['First', 'Second']);
  });
});

describe('CrmAccountFeedComponent', () => {
  let fixture: ComponentFixture<CrmAccountFeedComponent>;
  let component: CrmAccountFeedComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmAccountFeedComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    spyOn(TestBed.inject(CrmUsersService), 'users').and.returnValue(of(USERS));
    fixture = TestBed.createComponent(CrmAccountFeedComponent);
    component = fixture.componentInstance;
    component.accountId = ACCOUNT_ID;
  });

  const show = (updates: any[]) => {
    fixture.componentRef.setInput('updates', updates);
    fixture.detectChanges();
  };

  it('shows each post with its author, time and highlighted mentions, and its comments', () => {
    show([{ id: 'p1', userId: MONA, content: `Renewal call booked with @[Omar Saleh](${OMAR})`, createdAt: '2026-10-20T10:30:00Z',
      comments: [{ id: 'c1', updateId: 'p1', userId: OMAR, commentText: 'Great, thanks!', createdAt: '2026-10-20T11:00:00Z' }] }]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.af-post .af-author')?.textContent).toContain('Mona Adel');
    expect(el.querySelector('.af-post .af-time')?.getAttribute('datetime')).toBe('2026-10-20T10:30:00.000Z');
    expect(el.querySelector('.af-mention')?.textContent?.trim()).toBe('@Omar Saleh');
    expect(el.querySelector('.af-comment .af-author')?.textContent).toContain('Omar Saleh');
    expect(el.querySelector('.af-comment .af-text')?.textContent?.trim()).toBe('Great, thanks!');
  });

  it('posts on the server first, and shows the feed the server sends back', () => {
    component.available = true;
    show([]);
    const post = spyOn(TestBed.inject(AccountsService), 'postFeed').and.returnValue(of({
      id: ACCOUNT_ID, updates: [{ id: 'p9', userId: MONA, content: `Ping @[Omar Saleh](${OMAR})`, createdAt: '2026-10-20T12:00:00Z', comments: [] }],
    } as any));
    component.post(`Ping @[Omar Saleh](${OMAR})`);
    fixture.detectChanges();
    expect(post).toHaveBeenCalledWith(ACCOUNT_ID, `Ping @[Omar Saleh](${OMAR})`, null);
    expect(component.posts.map(p => p.id)).toEqual(['p9']);
  });

  it('comments on a post by its id, and closes the comment box once saved', () => {
    component.available = true;
    show([{ id: 'p1', userId: MONA, content: 'Hello', createdAt: '2026-10-20T10:00:00Z', comments: [] }]);
    const post = spyOn(TestBed.inject(AccountsService), 'postFeed').and.returnValue(of({
      updates: [{ id: 'p1', userId: MONA, content: 'Hello', createdAt: '2026-10-20T10:00:00Z',
        comments: [{ id: 'c1', updateId: 'p1', userId: OMAR, commentText: 'Hi', createdAt: '2026-10-20T10:05:00Z' }] }],
    } as any));
    component.toggleReply(component.posts[0]);
    component.comment(component.posts[0], 'Hi');
    expect(post).toHaveBeenCalledWith(ACCOUNT_ID, 'Hi', 'p1');
    expect(component.replying.has('p1')).toBeFalse();
    expect(component.posts[0].comments.map(c => c.text)).toEqual(['Hi']);
  });

  it('keeps what was typed and says why when the server does not save it', () => {
    component.available = true;
    show([]);
    spyOn(TestBed.inject(AccountsService), 'postFeed').and.returnValue(throwError(() => ({ status: 403 })));
    component.post('Hello');
    expect(component.error).toContain('permission');
    expect(component.posts).toEqual([]);
  });

  it('says posting waits for the gateway, and sends nothing, while it does not take Account Updates', async () => {
    component.available = false;
    show([]);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.af-note')?.textContent).toContain('API gateway does not take Account Updates');
    expect((el.querySelector('.fc-text') as HTMLTextAreaElement).disabled).toBeTrue();

    TestBed.inject(HttpTestingController).expectNone(() => true);
  });

  it('posts through the account\'s PUT as feedPost, which the gateway now takes', () => {
    let account: any = null;
    TestBed.inject(AccountsService).postFeed(ACCOUNT_ID, 'Hello', 'p1').subscribe(a => account = a);
    const req = TestBed.inject(HttpTestingController).expectOne(r => r.method === 'PUT' && r.url.endsWith('/Accounts/v1/'));
    expect(req.request.body).toEqual({ id: ACCOUNT_ID, feedPost: { content: 'Hello', updateId: 'p1' } });
    req.flush({ status: 200, data: { id: ACCOUNT_ID, updates: [] } });
    expect(account.id).toBe(ACCOUNT_ID);
  });
});

describe('CrmFeedComposerComponent', () => {
  it('lists users on "@", inserts the one picked, and sends it as a mention', async () => {
    await TestBed.configureTestingModule({ imports: [CrmFeedComposerComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CrmFeedComposerComponent);
    const composer = fixture.componentInstance;
    composer.users = USERS;
    fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;

    composer.text = 'Call @om';
    box.value = composer.text;
    box.setSelectionRange(composer.text.length, composer.text.length);
    composer.onInput();
    expect(composer.suggestions.map(u => u.name)).toEqual(['Omar Saleh']);

    composer.pick(composer.suggestions[0]);
    expect(composer.text).toBe('Call @Omar Saleh ');
    composer.text += 'today';
    let sent = '';
    composer.posted.subscribe(t => sent = t);
    composer.submit();
    expect(sent).toBe(`Call @[Omar Saleh](${OMAR}) today`);
  });
});
