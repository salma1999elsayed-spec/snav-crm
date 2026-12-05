import { DOCUMENT } from '@angular/common';
import { ENVIRONMENT_INITIALIZER, EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';

/**
 * Text people type (notes, comments, descriptions, call results, reasons) as every CRM screen shows it:
 *
 * - `crm-text-wrap`: keeps the line breaks it was typed with and wraps long words and URLs instead of
 *   running out of its box. Only on an element whose content is the text alone (`>{{ text }}<`): it keeps
 *   whitespace, so template indentation inside the element would show.
 * - `crm-text-break`: wraps long words and URLs only, for an element with markup or indentation inside.
 * - `crm-menu-danger`: a menu's Delete in red (crmRowMenu), for menus appended to the body.
 *
 * The rules are added to the document by provideCrmTextWrap(), which every CRM module provides: the shell
 * does not load this app's styles.scss, and a component's own styles reach only its own template (dialogs
 * and drawers appended to the body included). The declarations are !important, as utility classes are, so a
 * component's `white-space: nowrap` cannot undo them.
 */
export const CRM_TEXT_WRAP_CSS = `
.crm-text-wrap {
  white-space: pre-wrap !important;
  overflow-wrap: anywhere !important;
  word-break: break-word !important;
  min-width: 0;
  max-width: 100%;
}
.crm-text-break {
  overflow-wrap: anywhere !important;
  word-break: break-word !important;
  min-width: 0;
  max-width: 100%;
}
.crm-menu-danger .p-menuitem-text,
.crm-menu-danger .p-menuitem-icon {
  color: var(--brand-danger) !important;
}
`;

const STYLE_ID = 'crm-text-wrap-styles';

/** Adds the text wrapping rules to the document, once however many modules ask. */
export function ensureCrmTextWrapStyles(doc: Document): void {
  if (!doc?.head || doc.getElementById(STYLE_ID)) { return; }
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CRM_TEXT_WRAP_CSS;
  doc.head.appendChild(style);
}

/** For a CRM module's providers: the `crm-text-wrap` and `crm-text-break` classes, on whichever page loads first. */
export function provideCrmTextWrap(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ENVIRONMENT_INITIALIZER, multi: true, useValue: () => ensureCrmTextWrapStyles(inject(DOCUMENT)) },
  ]);
}
