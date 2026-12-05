/**
 * A contact needs a way to reach them: a phone or an email, either one. Neither is required on
 * its own (requires only the Last Name). The backend refuses a contact with neither too
 * (ContactReachability, same message), so this check only says so before the save is sent.
 * Every place a contact is created or edited checks it: New Contact, the account's New Contact,
 * the contact's Edit and Clone, New Contact on the CRM home page, and both Convert Lead dialogs.
 */
export function hasPhoneOrEmail(phone: string | null | undefined, email: string | null | undefined): boolean {
  return !!(phone || '').trim() || !!(email || '').trim();
}

/** Under a contact form's Get in Touch heading, before anything is typed. */
export const PHONE_OR_EMAIL_HINT = 'At least one communication method (Phone or Email) is required.';

/** What to tell the user when a contact has neither. */
export const PHONE_OR_EMAIL_MESSAGE = 'Please provide at least a Phone number or an Email address.';
