import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, of, switchMap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';
import { CrmKnowledgeArticle, KnowledgeArticleApiService } from '../leads/knowlegde/knowledge-article-api.service';
import { postGetAll } from '../api/crm-get-all';

/** A knowledge article attached to a case: a CaseArticles row. */
export interface CaseArticleLink {
  id: string;
  caseId: string;
  articleId: string;
  /** The article's title as the server names it on the link. */
  title: string;
}

/** A link with the article it names, or null for an article the server no longer has. */
export interface AttachedArticle {
  link: CaseArticleLink;
  article: CrmKnowledgeArticle | null;
}

export function caseArticleFromServer(row: any, caseId = ''): CaseArticleLink {
  return {
    id: String(row?.id ?? ''),
    caseId: row?.caseId || caseId,
    articleId: String(row?.knowledgeArticleId ?? ''),
    title: row?.articleTitle ?? '',
  };
}

/**
 * Knowledge articles attached to cases (CRMCaseArticles), so an agent can see which articles a case was answered
 * with. Read from and written to the server directly; nothing is kept on the device. As in a standard CRM, only a
 * published article can be attached, and an article is attached to a case once (the server refuses either).
 */
@Injectable({ providedIn: 'root' })
export class CaseArticleService {

  constructor(private http: HttpClient, private articles: KnowledgeArticleApiService) { }

  /** The links of a case (CaseArticles/v1/GetAll { caseId }). */
  links(caseId: string): Observable<CaseArticleLink[]> {
    if (!GUID_PATTERN.test(caseId)) { return of([]); }
    return postGetAll(this.http, 'CaseArticles', { caseId }).pipe(
      map(body => unwrapItems<any>(body).map(r => caseArticleFromServer(r, caseId))
        .filter(l => l.caseId.toLowerCase() === caseId.toLowerCase())),
    );
  }

  /** The articles attached to a case, each with the article as the server has it now. */
  forCase(caseId: string): Observable<AttachedArticle[]> {
    return this.links(caseId).pipe(switchMap(links => {
      if (!links.length) { return of([] as AttachedArticle[]); }
      return this.articles.byIds(links.map(l => l.articleId)).pipe(map(found => {
        const byId = new Map(found.map(a => [a.id.toLowerCase(), a]));
        return links.map(link => ({ link, article: byId.get(link.articleId.toLowerCase()) ?? null }));
      }));
    }));
  }

  /** Published articles matching the case's subject and description, best first, leaving out those attached. */
  suggestionsFor(subject: string, description: string, attachedIds: readonly string[]): Observable<CrmKnowledgeArticle[]> {
    return this.articles.publishedMatching(`${subject} ${description}`, attachedIds);
  }

  /** Attaches a published article to a case. Errors with why when the article cannot be attached. */
  attach(caseId: string, article: CrmKnowledgeArticle): Observable<CaseArticleLink> {
    if (!GUID_PATTERN.test(caseId)) { return throwError(() => new Error('Open the case again before attaching an article.')); }
    if (article.publicationStatus !== 'Published') {
      return throwError(() => new Error(`${article.articleNumber || article.title} is ${article.publicationStatus}. Only a published article can be attached.`));
    }
    return this.attachById(caseId, article.id).pipe(map(link => ({ ...link, title: link.title || article.title })));
  }

  /** POST CaseArticles/v1 { caseId, knowledgeArticleId }. */
  attachById(caseId: string, articleId: string): Observable<CaseArticleLink> {
    return this.http.post<unknown>(getUrl('CaseArticles'), { caseId, knowledgeArticleId: articleId }).pipe(map(body => {
      const row = unwrapEnvelope<any>(body);
      if (!GUID_PATTERN.test(String(row?.id ?? ''))) { throw new Error('The server answered without the attachment.'); }
      return caseArticleFromServer({ knowledgeArticleId: articleId, ...row }, caseId);
    }));
  }

  /** DELETE CaseArticles/v1/{id}: the article stays in the knowledge base. */
  detach(linkId: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('CaseArticles') + linkId).pipe(map(body => { unwrapEnvelope(body); }));
  }
}
