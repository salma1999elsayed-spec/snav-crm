import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Dropdown } from 'primeng/dropdown';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CaseServerStub } from '../../cases/case-server.testing';
import { QueueAdminService } from '../../queues/queue-admin.service';
import { KnowledgeComponent } from './knowlegde.component';

describe('KnowledgeComponent', () => {
  let component: KnowledgeComponent;
  let fixture: ComponentFixture<KnowledgeComponent>;
  let server: CaseServerStub;
  let users: jasmine.Spy;
  // The tests grant every permission.

  beforeEach(async () => {
    server = new CaseServerStub();
    users = jasmine.createSpy('users').and.returnValue(of([{ id: 'u1', name: 'Mona Adel' }, { id: 'u2', name: 'Omar Saleh' }]));
    await TestBed.configureTestingModule({
      imports: [KnowledgeComponent],
      providers: [
        { provide: HttpClient, useValue: server.http },
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
        { provide: QueueAdminService, useValue: { users } },
      ],
    }).compileComponents();
  });

  const open = () => {
    fixture = TestBed.createComponent(KnowledgeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('lists the articles a page at a time from the server', () => {
    server.seedArticle({ title: 'Router setup', viewCount: 12 });
    open();
    expect(server.calls.some(c => c.entity === 'KnowledgeArticles' && c.suffix === 'page')).toBeTrue();
    expect(component.articles.map(a => [a.title, a.viewCount])).toEqual([['Router setup', 12]]);
  });

  it('opens an article with nothing written: a read must not change it', () => {
    server.seedArticle({ title: 'Router setup', viewCount: 12 });
    open();
    component.viewArticle(component.articles[0]);
    expect(component.showQuickView).toBeTrue();
    expect(server.writes()).toEqual([]);
  });

  it('says why the articles could not be read, and reads them again on Try again', () => {
    server.failingReads.add('KnowledgeArticles');
    open();
    expect(fixture.nativeElement.querySelector('[data-test="articles-error"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Solve issues faster with Knowledge');

    server.failingReads.delete('KnowledgeArticles');
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="articles-error"]')).toBeNull();
  });

  it('creates a Draft on the server with a KA- number, and lists it once the server has it', () => {
    open();
    component.openNewArticle();
    component.draftArticle = { title: 'Reset a password', urlName: 'reset-password', body: '', visibleInternal: true, visibleCustomer: false };
    component.saveArticle();
    const post = server.writes().find(w => w.method === 'POST' && w.entity === 'KnowledgeArticles')!;
    expect(post.body).toEqual(jasmine.objectContaining({ title: 'Reset a password', publicationStatus: 'Draft' }));
    expect(post.body.articleNumber).toMatch(/^KA-[0-9A-F]{8}$/);
    expect(component.showArticleDialog).toBeFalse();
    expect(component.articles.map(a => a.title)).toEqual(['Reset a password']);
  });

  it("keeps the dialog open with the server's reason when it refuses the article", () => {
    open();
    server.refusals['POST KnowledgeArticles'] = 'Title must be 200 characters or fewer.';
    component.openNewArticle();
    component.draftArticle = { title: 'Too long', urlName: 'too-long', body: '', visibleInternal: true, visibleCustomer: false };
    component.saveArticle();
    expect(component.showArticleDialog).toBeTrue();
    expect(component.saveError).toBe('Title must be 200 characters or fewer.');
    expect(component.busy).toBeFalse();
  });

  it('says what is missing when Save has no title or URL name, and sends nothing', () => {
    open();
    component.openNewArticle();
    component.saveArticle();
    expect(component.saveError).toBe('Enter a title and a URL name.');

    component.draftArticle.title = 'Reset a password';
    component.saveArticle();
    expect(component.saveError).toBe('Enter a URL name.');

    component.draftArticle = { ...component.draftArticle, title: ' ', urlName: 'reset-password' };
    component.saveArticle();
    expect(component.saveError).toBe('Enter a title.');
    expect(component.showArticleDialog).toBeTrue();
    expect(server.writes()).toEqual([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="article-save-error"]').textContent).toContain('Enter a title.');
  });

  it('opens on All Articles and has no Recently Viewed view: the server keeps no view history', () => {
    open();
    expect(component.activeView).toBe('All Articles');
    expect(component.views).not.toContain('Recently Viewed');
    expect(component.builtInViews).not.toContain('Recently Viewed');

    component.views.push('Mine');
    component.activeView = 'Mine';
    component.deleteCurrentView();
    expect(component.activeView).toBe('All Articles');
  });

  describe('the Assign dialog', () => {
    // The paginator has a dropdown of its own.
    const dropdown = (): Dropdown => fixture.debugElement.queryAll(By.directive(Dropdown)).map(d => d.componentInstance).find(d => d.editable);
    const input = () => fixture.nativeElement.querySelector('input.p-dropdown-label') as HTMLInputElement;
    const openAssign = async () => {
      component.articles.forEach(a => a.selected = true);
      component.onAssign();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('offers the users, says it can be typed, and has no menu of owner types', async () => {
      server.seedArticle({ title: 'Router setup' });
      open();
      await openAssign();
      expect(users).toHaveBeenCalledTimes(1);
      expect(dropdown().editable).toBeTrue();
      expect(dropdown().filter).toBeTrue();
      expect(dropdown().options!.map((u: any) => u.name)).toEqual(['Mona Adel', 'Omar Saleh']);
      expect(input().getAttribute('placeholder')).toBe('Choose or type the new owner');
      expect(fixture.nativeElement.textContent).not.toContain('Queues');
    });

    it('saves the chosen name as the owner on the server', async () => {
      const article = server.seedArticle({ title: 'Router setup', owner: 'Sara' });
      open();
      await openAssign();
      component.assignOwner = 'Mona Adel';
      component.submitAssign();
      expect(server.row('KnowledgeArticles', article.id).owner).toBe('Mona Adel');
      expect(component.showAssign).toBeFalse();
    });

    it('still takes a typed name when the user list could not be read', async () => {
      users.and.returnValue(of([]));
      const article = server.seedArticle({ title: 'Router setup', owner: 'Sara' });
      open();
      await openAssign();
      input().value = 'Nadia Karim';
      input().dispatchEvent(new Event('input'));
      fixture.detectChanges();
      component.submitAssign();
      expect(server.row('KnowledgeArticles', article.id).owner).toBe('Nadia Karim');
    });

    it('saves nothing with no name', async () => {
      server.seedArticle({ title: 'Router setup' });
      open();
      await openAssign();
      component.submitAssign();
      expect(server.writes()).toEqual([]);
      expect(component.showAssign).toBeTrue();
    });
  });

  it('publishes the selected articles on the server, and archives one', () => {
    const a = server.seedArticle({ title: 'A', publicationStatus: 'Draft' });
    const b = server.seedArticle({ title: 'B', publicationStatus: 'Draft' });
    open();
    component.articles.forEach(x => x.selected = true);
    component.onPublish();
    expect([server.row('KnowledgeArticles', a.id).publicationStatus, server.row('KnowledgeArticles', b.id).publicationStatus])
      .toEqual(['Published', 'Published']);
    expect(component.alertMessage).toBe('2 articles were published.');

    component.onArchive(component.articles.find(x => x.id === a.id)!);
    expect(server.row('KnowledgeArticles', a.id).publicationStatus).toBe('Archived');
  });
});
