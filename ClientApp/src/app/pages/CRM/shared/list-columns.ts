/** One column a list page can show. The page draws each cell by `key`; the picker shows `label`. */
export interface ListColumn {
  key: string;
  label: string;
  /** Always shown and cannot be hidden (the record's name). */
  locked?: boolean;
  /** Shown when no columns were chosen. Leaving it out of every column shows all of them. */
  default?: boolean;
  /** The header sorts by the column (the page's own sort key, usually the same as `key`). */
  sortable?: boolean;
  /** A narrow or centred cell, for the page's CSS. */
  className?: string;
}

export type ListSortDirection = 'asc' | 'desc';

export interface ListSort {
  field: string;
  direction: ListSortDirection;
}

/** What a saved list view keeps besides its filters: the visible columns in order and the sort. */
export interface ListLayout {
  /** Column keys in order; empty means the page's default columns. */
  columns: string[];
  sort: ListSort | null;
}

export const NO_LAYOUT: ListLayout = { columns: [], sort: null };

/** A sort as the server keeps it, or null when it is not one. */
export function listSortOf(field: unknown, direction: unknown): ListSort | null {
  return typeof field === 'string' && field ? { field, direction: direction === 'desc' ? 'desc' : 'asc' } : null;
}

/**
 * The columns a list page shows, in order. Pages read `visible` to draw the header and the cells, the column picker
 * edits it, and a saved view stores `keys()` (empty while the page shows its defaults, so a view made before a new
 * column was added picks it up). Keys a page no longer has are skipped, and locked columns are always shown.
 */
export class ColumnLayout {
  visible: ListColumn[] = [];
  private readonly byKey: Map<string, ListColumn>;

  constructor(readonly all: readonly ListColumn[]) {
    this.byKey = new Map(all.map(c => [c.key, c]));
    this.reset();
  }

  /** The columns not shown, in the page's order. */
  get hidden(): ListColumn[] {
    const shown = new Set(this.visible.map(c => c.key));
    return this.all.filter(c => !shown.has(c.key));
  }

  get defaultKeys(): string[] {
    const chosen = this.all.filter(c => c.default || c.locked);
    return (chosen.some(c => c.default) ? chosen : this.all).map(c => c.key);
  }

  /** The keys a saved view keeps: none while the page shows its defaults. */
  keys(): string[] {
    const keys = this.visible.map(c => c.key);
    const defaults = this.defaultKeys;
    return keys.length === defaults.length && keys.every((k, i) => k === defaults[i]) ? [] : keys;
  }

  isDefault(): boolean {
    return this.keys().length === 0;
  }

  has(key: string): boolean {
    return this.visible.some(c => c.key === key);
  }

  /** Shows these columns in this order; nothing usable puts the defaults back. */
  apply(keys: readonly string[] | null | undefined): void {
    const seen = new Set<string>();
    const chosen = (keys ?? [])
      .map(k => this.byKey.get(k))
      .filter((c): c is ListColumn => !!c && !seen.has(c.key) && !!seen.add(c.key));
    if (!chosen.length) { this.reset(); return; }
    this.visible = this.withLocked(chosen);
  }

  /** The picker's answer: the columns to show, in order. */
  setVisible(columns: readonly ListColumn[]): void {
    this.apply(columns.map(c => c.key));
  }

  /** Shows or hides one column (a locked one stays); a column shown again goes back to the end. */
  toggle(key: string): void {
    const column = this.byKey.get(key);
    if (!column || column.locked) { return; }
    this.visible = this.has(key) ? this.visible.filter(c => c.key !== key) : [...this.visible, column];
  }

  reset(): void {
    this.visible = this.defaultKeys.map(k => this.byKey.get(k)!);
  }

  /** Locked columns missing from a choice go first, in the page's order. */
  private withLocked(chosen: ListColumn[]): ListColumn[] {
    const missing = this.all.filter(c => c.locked && !chosen.includes(c));
    return [...missing, ...chosen];
  }
}

/** A plain cell: the value as text, a dash when there is none (0 is a value). */
export function listCellText(value: unknown): string {
  if (value === null || value === undefined) { return '—'; }
  if (typeof value === 'object') { return String((value as any).text ?? (value as any).name ?? (value as any).label ?? '—'); }
  const text = String(value).trim();
  return text ? text : '—';
}
