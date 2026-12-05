import { InjectionToken } from '@angular/core';
import { Observable, of } from 'rxjs';

/** A predefined email: its subject and body (HTML) may hold {{placeholders}}, filled when it is picked. */
export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
}

/**
 * The merge fields a template can use. The record page supplies the record's (activity-drafts
 * ActivityDialogContext.mergeFields); the signed-in user's name is added by the dialog.
 */
export const MERGE_FIELDS = [
  'Recipient.FirstName', 'Recipient.Name', 'Record.Name', 'Account.Name', 'User.Name',
] as const;
export type MergeField = typeof MERGE_FIELDS[number];
export type MergeValues = Partial<Record<MergeField, string>>;

/** The standard templates every record page offers. */
export const STANDARD_EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'introduction',
    name: 'Introduction',
    subject: 'Introduction from {{User.Name}}',
    body: '<p>Dear {{Recipient.FirstName}},</p><p>My name is {{User.Name}}, and I will be your point of contact for {{Account.Name}}. '
      + 'I would welcome a short call to understand your needs and how we can help.</p><p>Best regards,<br>{{User.Name}}</p>',
  },
  {
    id: 'follow-up',
    name: 'Follow-up',
    subject: 'Following up: {{Record.Name}}',
    body: '<p>Dear {{Recipient.FirstName}},</p><p>I am following up on our recent conversation about {{Record.Name}}. '
      + 'Please let me know if you have any questions or if there is anything else I can provide.</p><p>Best regards,<br>{{User.Name}}</p>',
  },
  {
    id: 'send-quote',
    name: 'Send Quote',
    subject: 'Your quote: {{Record.Name}}',
    body: '<p>Dear {{Recipient.FirstName}},</p><p>Thank you for your interest. Please find our quote for {{Record.Name}} attached. '
      + 'I am happy to walk you through it at your convenience.</p><p>Best regards,<br>{{User.Name}}</p>',
  },
  {
    id: 'meeting-recap',
    name: 'Meeting Recap',
    subject: 'Recap of our meeting: {{Record.Name}}',
    body: '<p>Dear {{Recipient.FirstName}},</p><p>Thank you for your time today. Here is a short summary of what we discussed and the agreed next steps:</p>'
      + '<ul><li></li></ul><p>Best regards,<br>{{User.Name}}</p>',
  },
];

/**
 * Where the email templates come from. The standard list by default; provide another source
 * (e.g. templates kept on the server) to replace it without changing the dialog.
 */
export const EMAIL_TEMPLATE_SOURCE = new InjectionToken<() => Observable<EmailTemplate[]>>('EMAIL_TEMPLATE_SOURCE', {
  providedIn: 'root',
  factory: () => () => of(STANDARD_EMAIL_TEMPLATES),
});

const PLACEHOLDER = /\{\{\s*([A-Za-z]+\.[A-Za-z]+)\s*\}\}/g;

/**
 * Fills a template's {{placeholders}}. A field with no value is left out ("Dear ," reads better
 * fixed by hand than "Dear {{Recipient.FirstName}},"). In HTML the values are escaped.
 */
export function mergeTemplate(text: string, values: MergeValues, html = false): string {
  return text.replace(PLACEHOLDER, (_match, key: string) => {
    const value = (values[key as MergeField] || '').trim();
    return html ? escapeHtml(value) : value;
  });
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
