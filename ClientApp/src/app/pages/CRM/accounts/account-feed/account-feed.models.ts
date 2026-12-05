import { serverTimestamp } from '../../crm-payload.util';

/** A comment under an account update. */
export interface FeedComment {
  id: string;
  updateId: string;
  userId: string;
  text: string;
  createdAt: Date;
  mentionedUserIds: string[];
}

/** A post on an account's Updates feed (a collaboration feed), with its comments oldest first. */
export interface FeedPost {
  id: string;
  userId: string;
  text: string;
  createdAt: Date;
  comments: FeedComment[];
  mentionedUserIds: string[];
}

/** A piece of a post as it is shown: plain text, or a mentioned user. */
export type FeedSegment = { kind: 'text'; text: string } | { kind: 'mention'; name: string; userId: string };

/** How a mention is written in a post, and how the server reads it (AccountFeedLog.Mention). */
const MENTION = /@\[([^\]\r\n]{1,100})\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)/g;

export function mentionMarkup(name: string, userId: string): string {
  return `@[${name.replace(/[\]\r\n]/g, ' ').trim()}](${userId})`;
}

/** The text in pieces, each mention on its own, for showing it with the mentioned users highlighted. */
export function feedSegments(text: string): FeedSegment[] {
  const segments: FeedSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    if (m.index! > last) { segments.push({ kind: 'text', text: text.slice(last, m.index) }); }
    segments.push({ kind: 'mention', name: m[1], userId: m[2].toLowerCase() });
    last = m.index! + m[0].length;
  }
  if (last < text.length) { segments.push({ kind: 'text', text: text.slice(last) }); }
  return segments;
}

/** The user ids a text mentions, each once. */
export function mentionedUserIds(text: string): string[] {
  return [...new Set([...text.matchAll(MENTION)].map(m => m[2].toLowerCase()))];
}

/**
 * The text a composer sends: each "@Name" the user picked from the list becomes a mention the
 * server reads (@[Name](userId)). A picked name the user then deleted is left out.
 */
export function withMentionMarkup(text: string, picked: { name: string; userId: string }[]): string {
  let out = text;
  const seen = new Set<string>();
  // Longest names first, so "@Ann Lee" is not taken for "@Ann".
  [...picked].sort((a, b) => b.name.length - a.name.length).forEach(p => {
    const key = `${p.userId}|${p.name}`;
    if (seen.has(key)) { return; }
    seen.add(key);
    const plain = '@' + p.name;
    const pattern = new RegExp(plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w\\]])', 'g');
    out = out.replace(pattern, (match, offset: number, whole: string) =>
      // Not inside a mention already written out.
      whole.slice(Math.max(0, offset - 1), offset) === '[' ? match : mentionMarkup(p.name, p.userId));
  });
  return out;
}

/** The feed as the server sends it with the account (AccountResponse updates). */
export function feedFromDto(updates: unknown): FeedPost[] {
  const date = (v: unknown) => new Date(serverTimestamp(v) ?? Date.now());
  return (Array.isArray(updates) ? updates : [])
    .map((u: any): FeedPost => ({
      id: u?.id ?? '',
      userId: u?.userId ?? '',
      text: u?.content ?? '',
      createdAt: date(u?.createdAt),
      mentionedUserIds: Array.isArray(u?.mentionedUserIds) ? u.mentionedUserIds : mentionedUserIds(u?.content ?? ''),
      comments: (Array.isArray(u?.comments) ? u.comments : [])
        .map((c: any): FeedComment => ({
          id: c?.id ?? '',
          updateId: c?.updateId ?? u?.id ?? '',
          userId: c?.userId ?? '',
          text: c?.commentText ?? '',
          createdAt: date(c?.createdAt),
          mentionedUserIds: Array.isArray(c?.mentionedUserIds) ? c.mentionedUserIds : mentionedUserIds(c?.commentText ?? ''),
        }))
        .sort((a: FeedComment, b: FeedComment) => a.createdAt.getTime() - b.createdAt.getTime()),
    }))
    .filter(p => p.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
