import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope } from '../../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../../crm-payload.util';
import { CrmPageApi, ServerPage, ServerPageQuery } from '../../shared/server-paging';
import { currentUserName, userDisplayName } from '../../shared/user-display.util';

export type ArticlePublicationStatus = 'Draft' | 'Published' | 'Archived';

/** A knowledge article as the knowledge screens show it: the server's KnowledgeArticleResponse. */
export interface CrmKnowledgeArticle {
  id: string;
  articleNumber: string;
  title: string;
  urlName: string;
  summary: string;
  body: string;
  /** Not edited here, but sent back on each update so it is not cleared. */
  category: string;
  publicationStatus: ArticlePublicationStatus;
  validationStatus: string;
  visibleInternal: boolean;
  visibleCustomer: boolean;
  /** As the server counts it. */
  viewCount: number;
  owner: string;
  /** ISO dates; '' or undefined when the server sent none. */
  createdDate: string;
  lastModifiedDate?: string;
  lastModifiedBy?: string;
  publishedDate?: string;
  archivedDate?: string;
  archivedBy?: string;
}

/** What New Knowledge asks for; the server makes it a Draft. */
export interface NewKnowledgeArticle {
  title: string;
  urlName: string;
  body: string;
  summary?: string;
  visibleInternal: boolean;
  visibleCustomer: boolean;
}

/** What an edit of an article can change; the rest goes back as the server has it. */
export type KnowledgeArticleChange = Partial<Pick<CrmKnowledgeArticle,
  'title' | 'urlName' | 'summary' | 'body' | 'publicationStatus' | 'validationStatus' | 'visibleInternal' | 'visibleCustomer' | 'owner'>>;

const STATUSES: readonly ArticlePublicationStatus[] = ['Draft', 'Published', 'Archived'];

/** How many words of a case's subject suggestions are searched by, longest first. */
const SUGGESTION_WORDS = 4;

/**
 * A new article's number. The server does not number articles (it keeps what it is sent), so an article made here
 * is KA- and the first 8 characters of a random id, which no other device can hand out too (the device counter that
 * gave KA-000001, KA-000002… is gone). An article keeps the number the server holds.
 */
export function newArticleNumber(): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
  return `KA-${random.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** A KnowledgeArticleResponse as the knowledge screens read it. */
export function articleFromServer(s: any): CrmKnowledgeArticle {
  const status = (STATUSES as readonly string[]).includes(s?.publicationStatus)
    ? s.publicationStatus as ArticlePublicationStatus
    : (s?.isPublished ? 'Published' : 'Draft');
  return {
    id: String(s?.id ?? ''),
    articleNumber: s?.articleNumber ?? '',
    title: s?.title ?? '',
    urlName: s?.urlName ?? '',
    summary: s?.summary ?? '',
    body: s?.body ?? '',
    category: s?.category ?? '',
    publicationStatus: status,
    validationStatus: s?.validationStatus || 'Not Validated',
    visibleInternal: !!s?.visibleInternal,
    visibleCustomer: !!s?.visibleCustomer,
    viewCount: Number(s?.viewCount) || 0,
    owner: s?.owner ?? '',
    createdDate: serverTimestamp(s?.createdAt) ?? '',
    lastModifiedDate: serverTimestamp(s?.lastModified),
    lastModifiedBy: s?.lastModifiedBy ? userDisplayName(s.lastModifiedBy) : undefined,
    publishedDate: serverTimestamp(s?.publishedDate),
    archivedDate: serverTimestamp(s?.archivedDate),
    archivedBy: s?.archivedBy || undefined,
  };
}

/** The words of a text a suggestion is searched by: four letters or more, each once, longest first. */
export function suggestionWords(text: string): string[] {
  const words = (text || '').toLowerCase().split(/\W+/).filter(w => w.length >= 4);
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

/**
 * Knowledge articles on the CRM server (CRMKnowledgeArticles), read when a screen needs them and written to it
 * directly: nothing is kept on the device. A failed call errors with the server's reason (catalogErrorText reads it).
 * Opening an article sends nothing: the view count shown is the server's.
 */
@Injectable({ providedIn: 'root' })
export class KnowledgeArticleApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi) { }

  /** One page of articles (KnowledgeArticles/v1/page), searched, filtered and sorted on the server. */
  page(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmKnowledgeArticle>> {
    return this.pageApi.page('KnowledgeArticles', pageIndex, pageSize, query)
      .pipe(map(page => ({ items: page.items.map(articleFromServer), total: page.total })));
  }

  /** The articles with these ids, as the server has them (one page filtered by Id); one it no longer has is left out. */
  byIds(ids: string[]): Observable<CrmKnowledgeArticle[]> {
    const wanted = [...new Set(ids.filter(id => GUID_PATTERN.test(id)))];
    if (!wanted.length) { return of([]); }
    return this.page(1, Math.max(wanted.length, 6), { filters: { Id: { value: wanted.join(','), op: 'in' } } })
      .pipe(map(page => page.items.filter(a => wanted.some(id => id.toLowerCase() === a.id.toLowerCase()))));
  }

  /**
   * Published articles that share a word (four letters or more) with the text, best match first: the server is
   * searched by each of its longest words, and an article matching more of them comes first. `exclude` are left out.
   */
  publishedMatching(text: string, exclude: readonly string[] = [], limit = 5): Observable<CrmKnowledgeArticle[]> {
    const words = suggestionWords(text).slice(0, SUGGESTION_WORDS);
    if (!words.length) { return of([]); }
    const skip = new Set(exclude.map(id => id.toLowerCase()));
    return forkJoin(words.map(word => this.page(1, 10, { search: word, filters: { PublicationStatus: 'Published' } }))).pipe(
      map(pages => {
        const found = new Map<string, CrmKnowledgeArticle>();
        pages.forEach(p => p.items.forEach(a => found.set(a.id.toLowerCase(), a)));
        return [...found.values()]
          .filter(a => a.publicationStatus === 'Published' && !skip.has(a.id.toLowerCase()))
          .map(a => {
            const said = `${a.title} ${a.summary}`.toLowerCase();
            return { a, score: words.filter(w => said.includes(w)).length };
          })
          .filter(x => x.score > 0)
          .sort((x, y) => y.score - x.score)
          .slice(0, limit)
          .map(x => x.a);
      }),
    );
  }

  /** A new Draft, numbered KA-…, owned by whoever is signed in. */
  create(input: NewKnowledgeArticle): Observable<CrmKnowledgeArticle> {
    return this.http.post<unknown>(getUrl('KnowledgeArticles'), {
      title: input.title.trim(),
      body: input.body || '',
      articleNumber: newArticleNumber(),
      urlName: input.urlName.trim(),
      summary: input.summary || '',
      publicationStatus: 'Draft',
      isPublished: false,
      validationStatus: 'Not Validated',
      visibleInternal: !!input.visibleInternal,
      visibleCustomer: !!input.visibleCustomer,
      owner: currentUserName() || '',
    }).pipe(map(body => articleFromServer(saved(unwrapEnvelope<any>(body)))));
  }

  /**
   * Saves a change to an article (PUT KnowledgeArticles/v1). The server replaces every field it takes, so the rest
   * goes back as the article has it. A move to Published stamps the published date on the server; to Archived, the
   * archived date and who archived it (the user signed in here); back to Draft clears both.
   */
  update(article: CrmKnowledgeArticle, change: KnowledgeArticleChange): Observable<CrmKnowledgeArticle> {
    const next = { ...article, ...change };
    return this.http.put<unknown>(getUrl('KnowledgeArticles'), {
      id: article.id,
      title: (next.title || '').trim(),
      body: next.body || '',
      category: next.category || '',
      urlName: (next.urlName || '').trim(),
      summary: next.summary || '',
      publicationStatus: next.publicationStatus,
      validationStatus: next.validationStatus || '',
      visibleInternal: !!next.visibleInternal,
      visibleCustomer: !!next.visibleCustomer,
      owner: next.owner || '',
      // The server only ever raises the count, so the one it sent is what goes back.
      viewCount: Number(article.viewCount) || 0,
      modifiedBy: currentUserName() || '',
    }).pipe(map(body => {
      const row = unwrapEnvelope<any>(body);
      return row?.id ? articleFromServer(row) : { ...next };
    }));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('KnowledgeArticles') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }
}

/** A created row, which must carry the server's id. */
function saved(row: any): any {
  if (!GUID_PATTERN.test(String(row?.id ?? ''))) { throw new Error('The server answered without the new article.'); }
  return row;
}
