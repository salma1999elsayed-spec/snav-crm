// Every `lookup/all` endpoint on this BFF returns its items as { id, text, kv, avatar }.
// The label lives in `text` — not `description` or `code`, which is what the callers here
// used to read, so the dropdowns rendered a row per item with an empty label: options
// present, nothing visible to pick.
//
// The other names are kept as fallbacks because the non-lookup list endpoints (`/all`,
// `/page`) return the fuller entity shape, where description/code are the real fields.

export interface CrmLookupItem {
  id?: string;
  text?: string;
  description?: string;
  code?: string;
  name?: string;
}

export interface LookupSelectOption {
  label: string;
  value: string;
}

export function lookupLabel(item: CrmLookupItem): string {
  return item?.text || item?.description || item?.code || item?.name || '';
}

export function toSelectOptions(items: CrmLookupItem[]): LookupSelectOption[] {
  return (items || []).map(item => ({ label: lookupLabel(item), value: item.id || '' }));
}

/** Case-insensitive match against whichever field carries the label. */
export function lookupLabelMatches(item: CrmLookupItem, needle: string): boolean {
  return lookupLabel(item).toLowerCase().includes(needle.toLowerCase());
}
