import { PHONE_OR_EMAIL_MESSAGE, hasPhoneOrEmail } from './contact-reachability';

describe('contact reachability', () => {
  it('takes a phone or an email, either one, and neither is required alone', () => {
    expect(hasPhoneOrEmail('+20 100 000 0000', '')).toBeTrue();
    expect(hasPhoneOrEmail(null, 'mary@example.com')).toBeTrue();
    expect(hasPhoneOrEmail('  ', undefined)).toBeFalse();
    expect(hasPhoneOrEmail(undefined, null)).toBeFalse();
  });

  it('says what is missing in friendly words', () => {
    expect(PHONE_OR_EMAIL_MESSAGE).toBe('Please provide at least a Phone number or an Email address.');
  });
});
