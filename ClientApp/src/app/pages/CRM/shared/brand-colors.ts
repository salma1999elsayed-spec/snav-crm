/**
 * The brand palette (assets/scss/_brand.scss) for code that cannot use `var(--brand-…)`: chart libraries draw on a
 * canvas or write SVG attributes, which do not resolve CSS custom properties. Read when the chart is built; the
 * fallbacks are the brand's own values, for a test or a page without the stylesheet.
 */
const FALLBACK: Record<string, string> = {
  'primary': '#0F766E', 'primary-hover': '#115E59', 'primary-tint': '#F0FDFA',
  'secondary': '#3730A3', 'secondary-tint': '#EEF2FF',
  'gold': '#C59B27', 'gold-dark': '#A16207',
  'success': '#15803D', 'warning': '#B45309', 'danger': '#B91C1C',
  'text': '#0F172A', 'text-secondary': '#475569', 'text-muted': '#64748B',
  'border': '#E2E8F0', 'surface-subtle': '#F1F5F9',
  'chart-1': '#0F766E', 'chart-2': '#3730A3', 'chart-3': '#C59B27', 'chart-4': '#0EA5E9',
  'chart-5': '#B45309', 'chart-6': '#7C3AED', 'chart-7': '#15803D', 'chart-8': '#B91C1C',
};

export type BrandColor = keyof typeof FALLBACK | string;

/** A brand colour by its token name without the prefix: brandColor('primary') reads --brand-primary. */
export function brandColor(name: BrandColor): string {
  const fallback = FALLBACK[name] ?? '#0F766E';
  if (typeof document === 'undefined' || !document.documentElement) { return fallback; }
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--brand-${name}`).trim();
  return value || fallback;
}

/** The categorical chart colours, brand first (--brand-chart-1 … 8). */
export function brandChartPalette(): string[] {
  return [1, 2, 3, 4, 5, 6, 7, 8].map(i => brandColor(`chart-${i}`));
}
