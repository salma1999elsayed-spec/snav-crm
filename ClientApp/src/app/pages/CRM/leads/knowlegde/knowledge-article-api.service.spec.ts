import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import {
  CrmKnowledgeArticle, KnowledgeArticleApiService, articleFromServer, newArticleNumber, suggestionWords,
} from './knowledge-article-api.service';

const ID = '00000000-0000-4000-8000-0000000000a1';

describe('KnowledgeArticleApiService', () => {
  let service: KnowledgeArticleApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(KnowledgeArticleApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const serverArticle = (over: any = {}) => ({
    id: ID, title: 'Router setup', body: '<p>Plug it in</p>', category: 'Network', articleNumber: 'KA-000042', urlName: 'router',
    summary: 'How to set it up', publicationStatus: 'Published', isPublished: true, validationStatus: 'Validated',
    visibleInternal: true, visibleCustomer: false, viewCount: 12, owner: 'Mona', createdAt: '2026-10-01T08:00:00Z',
    publishedDate: '2026-10-02T08:00:00Z', ...over,
  });

  it('numbers a new article KA- and 8 random characters, so no two devices hand out the same', () => {
    const a = newArticleNumber();
    expect(a).toMatch(/^KA-[0-9A-F]{8}$/);
    expect(newArticleNumber()).not.toBe(a);
  });

  it('reads a page of articles from the server, with the view count the server keeps', () => {
    let items: CrmKnowledgeArticle[] = [];
    service.page(1, 10, { search: 'router', filters: { PublicationStatus: 'Published' } }).subscribe(p => items = p.items);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('KnowledgeArticles/v1/page'));
    expect(req.request.body).toEqual(jasmine.objectContaining({ search: 'router', filters: { PublicationStatus: { value: 'Published', conOp: 0 } } }));
    req.flush({ status: 200, data: { items: [serverArticle()], pageInfo: { totalItems: 1 } } });
    expect(items[0]).toEqual(jasmine.objectContaining({ articleNumber: 'KA-000042', viewCount: 12, category: 'Network', publicationStatus: 'Published' }));
  });

  it('creates a Draft with a new KA- number, as the server answers it', () => {
    let saved: CrmKnowledgeArticle | undefined;
    service.create({ title: ' Router setup ', urlName: 'router', body: 'Plug it in', visibleInternal: true, visibleCustomer: false })
      .subscribe(a => saved = a);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('KnowledgeArticles/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      title: 'Router setup', urlName: 'router', publicationStatus: 'Draft', isPublished: false, validationStatus: 'Not Validated',
    }));
    expect(req.request.body.articleNumber).toMatch(/^KA-[0-9A-F]{8}$/);
    req.flush({ status: 200, data: serverArticle({ ...req.request.body, publicationStatus: 'Draft', viewCount: 0 }) });
    expect(saved).toEqual(jasmine.objectContaining({ id: ID, publicationStatus: 'Draft', articleNumber: req.request.body.articleNumber }));
  });

  it('sends every field an update replaces, its category and the server\'s view count too, and shows the answer', () => {
    let saved: CrmKnowledgeArticle | undefined;
    service.update(articleFromServer(serverArticle()), { publicationStatus: 'Archived' }).subscribe(a => saved = a);
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('KnowledgeArticles/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      id: ID, title: 'Router setup', category: 'Network', publicationStatus: 'Archived', viewCount: 12, owner: 'Mona',
    }));
    req.flush({ status: 200, data: serverArticle({ publicationStatus: 'Archived', archivedDate: '2026-10-09T08:00:00Z', archivedBy: 'Mona' }) });
    expect(saved).toEqual(jasmine.objectContaining({ publicationStatus: 'Archived', archivedBy: 'Mona', archivedDate: '2026-10-09T08:00:00.000Z' }));
  });

  it("errors with the server's reason when it refuses", () => {
    let error: any;
    service.delete(ID).subscribe({ error: e => error = e });
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('KnowledgeArticles/v1/' + ID))
      .flush({ status: 400, title: 'The article is attached to a case.', errors: null, data: null });
    expect(error.error.title).toContain('attached to a case');
  });

  it('reads articles by their ids in one page', () => {
    let found: CrmKnowledgeArticle[] = [];
    service.byIds([ID, ID, 'not-an-id']).subscribe(a => found = a);
    const req = http.expectOne(r => r.url.endsWith('KnowledgeArticles/v1/page'));
    expect(req.request.body.filters).toEqual({ Id: { value: ID, conOp: 3 } });
    req.flush({ status: 200, data: { items: [serverArticle()], pageInfo: { totalItems: 1 } } });
    expect(found.map(a => a.id)).toEqual([ID]);
  });

  it('searches suggestions by the longest words of the text, four letters or more', () => {
    expect(suggestionWords('My router is restarting every hour, router!')).toEqual(['restarting', 'router', 'every', 'hour']);
    let none: CrmKnowledgeArticle[] | undefined;
    service.publishedMatching('a to be').subscribe(a => none = a);
    expect(none).toEqual([]);
  });
});
