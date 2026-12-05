import { extractApiErrorMessage, replyLost } from './accounts.service';

/**
 * The BFF answers a rejection with an `errors` map. The gRPC servers add `rootCause` to it for the
 * log, and it usually repeats the named error word for word — which the toast then read out twice:
 * "This Lead has already been converted and is Read-Only. This Lead has already been converted
 * and is Read-Only."
 */
describe('extractApiErrorMessage', () => {
  const FALLBACK = 'Something went wrong.';

  it('says a repeated reason once', () => {
    const message = extractApiErrorMessage({
      error: {
        title: 'ConflictException',
        errors: {
          ConflictException: 'This Lead has already been converted and is Read-Only.',
          rootCause: 'This Lead has already been converted and is Read-Only.',
        },
      },
    }, FALLBACK);
    expect(message).toBe('This Lead has already been converted and is Read-Only.');
  });

  it('keeps every field a validation failure names, in order', () => {
    const message = extractApiErrorMessage({
      error: {
        errors: {
          FirstName: "'First Name' must not be empty.",
          LastName: "'Last Name' must not be empty.",
          rootCause: 'Command Validation Errors for type CreateContact',
        },
      },
    }, FALLBACK);
    expect(message).toBe("'First Name' must not be empty. 'Last Name' must not be empty.");
  });

  it('falls back to rootCause when it is the only thing explaining the failure', () => {
    const message = extractApiErrorMessage({
      error: { errors: { rootCause: 'The INSERT statement conflicted with the FOREIGN KEY constraint.' } },
    }, FALLBACK);
    expect(message).toBe('The INSERT statement conflicted with the FOREIGN KEY constraint.');
  });

  it('prefers detail over the exception type name, and the fallback over neither', () => {
    expect(extractApiErrorMessage(
      { error: { title: 'ConflictException', detail: 'Already converted.' } }, FALLBACK,
    )).toBe('Already converted.');
    expect(extractApiErrorMessage({ error: { errors: {} } }, FALLBACK)).toBe(FALLBACK);
    expect(extractApiErrorMessage(null, FALLBACK)).toBe(FALLBACK);
  });
});

describe('replyLost', () => {
  it('is no answer or a failure on the server\'s side, where the record may have been made all the same', () => {
    [0, 500, 502, 504].forEach(status => expect(replyLost({ status })).withContext(String(status)).toBeTrue());
  });

  it('is not a refusal, or an error with no status, which made nothing', () => {
    [400, 403, 404, 409].forEach(status => expect(replyLost({ status })).withContext(String(status)).toBeFalse());
    expect(replyLost({ error: { title: 'The lead was not converted.' } })).toBeFalse();
  });

});
