/**
 * When a record was created, as milliseconds, or 0 when it does not say. Reads a Date, an ISO
 * string, epoch milliseconds or a protobuf Timestamp ({ seconds, nanos }).
 */
export function createdTimeOf(record: unknown): number {
  const r = record as Record<string, unknown> | null | undefined;
  const raw = r?.['createdDate'] ?? r?.['createdAt'] ?? r?.['creationTime'];
  if (raw instanceof Date) { return raw.getTime() || 0; }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const time = new Date(raw).getTime();
    return Number.isFinite(time) ? time : 0;
  }
  if (raw && typeof raw === 'object' && typeof (raw as { seconds?: unknown }).seconds === 'number') {
    return (raw as { seconds: number }).seconds * 1000;
  }
  return 0;
}

/**
 * Orders records newest first, by creation time. Records that do not say when they were created
 * keep the order they arrived in, after the dated ones.
 */
export function newestFirst<T>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index, time: createdTimeOf(item) }))
    .sort((a, b) => (b.time - a.time) || (a.index - b.index))
    .map(entry => entry.item);
}

/** Puts a record at the top of a list, in place of any copy of it already there. */
export function prependRecord<T extends { id?: unknown }>(list: readonly T[], record: T): T[] {
  return [record, ...list.filter(item => item.id !== record.id)];
}
