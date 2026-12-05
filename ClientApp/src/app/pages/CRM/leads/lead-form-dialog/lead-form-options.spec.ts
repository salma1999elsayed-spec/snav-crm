import { isValidWebsite } from './lead-form-options';

describe('isValidWebsite', () => {
  it('accepts a domain with or without a scheme, path or query', () => {
    ['example.com', 'www.s-s.com.sa', 'https://example.com/', 'http://shop.example.com/a/b', 'example.com?ref=1', '']
      .forEach(site => expect(isValidWebsite(site)).withContext(site).toBeTrue());
  });

  it('refuses a word with no domain, or text with spaces', () => {
    ['sama', 'example .com', 'ftp://example.com', '.com']
      .forEach(site => expect(isValidWebsite(site)).withContext(site).toBeFalse());
  });
});
