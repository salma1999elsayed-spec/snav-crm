import { STANDARD_EMAIL_TEMPLATES, mergeTemplate } from './email-templates';

describe('email templates', () => {
  it('fills placeholders with the record\'s values, and leaves out the ones it has none for', () => {
    expect(mergeTemplate('Dear {{Recipient.FirstName}}, about {{ Record.Name }}', { 'Recipient.FirstName': 'Hiba', 'Record.Name': 'TMG deal' }))
      .toBe('Dear Hiba, about TMG deal');
    expect(mergeTemplate('Dear {{Recipient.FirstName}},', {})).toBe('Dear ,');
  });

  it('escapes the values it puts into a body', () => {
    expect(mergeTemplate('<p>{{Account.Name}}</p>', { 'Account.Name': 'A & B <Co>' }, true)).toBe('<p>A &amp; B &lt;Co&gt;</p>');
  });

  it('uses only the merge fields the dialog fills', () => {
    const used = STANDARD_EMAIL_TEMPLATES.flatMap(t => [...(t.subject + t.body).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map(m => m[1]));
    expect(new Set(used)).toEqual(new Set(['User.Name', 'Recipient.FirstName', 'Account.Name', 'Record.Name']));
  });
});
