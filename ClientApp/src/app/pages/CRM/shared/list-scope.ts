/** All the tenant's documents (quotes, orders, invoices), or the current user's own (the ones they created). */
export type ListScope = 'all' | 'mine';

/** My items: the documents the current user created (the server keeps the creator's user id in CreatedBy). */
export function scopeFilters(scope: ListScope, userId: string): Record<string, string> {
  return scope === 'mine' && userId ? { CreatedBy: userId } : {};
}
