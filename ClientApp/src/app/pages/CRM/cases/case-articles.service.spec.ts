import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';

import { AttachedArticle, CaseArticleService } from './case-articles.service';
import { CaseServerStub } from './case-server.testing';
import { articleFromServer } from '../leads/knowlegde/knowledge-article-api.service';

describe('CaseArticleService', () => {
  let server: CaseServerStub;
  let service: CaseArticleService;
  let kase: any;

  beforeEach(() => {
    server = new CaseServerStub();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: server.http }] });
    service = TestBed.inject(CaseArticleService);
    kase = server.seedCase({ subject: 'Customer forgot portal password' });
  });

  const attached = (): AttachedArticle[] => {
    let list: AttachedArticle[] = [];
    service.forCase(kase.id).subscribe(l => list = l);
    return list;
  };

  it('suggests published articles matching the case, best match first, leaving out those attached', () => {
    const reset = server.seedArticle({ title: 'Reset a forgotten password', summary: 'Steps to reset the portal password' });
    server.seedArticle({ title: 'Invoice currency rules' });
    server.seedArticle({ title: 'Password policy draft', publicationStatus: 'Draft', isPublished: false });

    let suggestions: any[] = [];
    service.suggestionsFor(kase.subject, '', []).subscribe(s => suggestions = s);
    expect(suggestions.map(a => a.title)).toEqual(['Reset a forgotten password']);
    // Searched on the server, one page per word, never read whole.
    expect(server.calls.filter(c => c.entity === 'KnowledgeArticles').every(c => c.suffix === 'page')).toBeTrue();

    service.suggestionsFor(kase.subject, '', [reset.id]).subscribe(s => suggestions = s);
    expect(suggestions).toEqual([]);
  });

  it('attaches a published article on the server and lists it with the article as the server has it', () => {
    const article = server.seedArticle({ title: 'Shipping delays', summary: 'Why parcels wait' });
    let linkId = '';
    service.attach(kase.id, articleFromServer(article)).subscribe(l => linkId = l.id);
    expect(server.writes().map(w => `${w.method} ${w.entity}`)).toEqual(['POST CaseArticles']);
    expect(server.writes()[0].body).toEqual({ caseId: kase.id, knowledgeArticleId: article.id });
    expect(attached().map(a => [a.link.id, a.article?.summary])).toEqual([[linkId, 'Why parcels wait']]);
  });

  it('refuses a draft article before asking the server, and a second attachment with the server\'s reason', () => {
    const draft = server.seedArticle({ title: 'Unfinished', publicationStatus: 'Draft' });
    let message = '';
    service.attach(kase.id, articleFromServer(draft)).subscribe({ error: (e: Error) => message = e.message });
    expect(message).toContain('Only a published article');
    expect(server.writes()).toEqual([]);

    const article = server.seedArticle({ title: 'Shipping delays' });
    service.attach(kase.id, articleFromServer(article)).subscribe();
    let refusal: any;
    service.attach(kase.id, articleFromServer(article)).subscribe({ error: e => refusal = e });
    expect(refusal.error.title).toContain('already attached');
  });

  it('detaches an article on the server', () => {
    const article = server.seedArticle({ title: 'Shipping delays' });
    const link = server.seed('CaseArticles', { caseId: kase.id, knowledgeArticleId: article.id });
    service.detach(link.id).subscribe();
    expect(server.writes().map(w => `${w.method} ${w.entity} ${w.suffix}`)).toEqual([`DELETE CaseArticles ${link.id}`]);
    expect(attached()).toEqual([]);
  });

  it('fails when the links cannot be read, rather than showing none', () => {
    server.failingReads.add('CaseArticles');
    let failed = false;
    service.forCase(kase.id).subscribe({ error: () => failed = true });
    expect(failed).toBeTrue();
  });
});
