import { unwrapEnvelope, unwrapItems } from './crm-api.contract';

/**
 * The BFF wraps every record in { status, title, data, errors, lookupsV2 } and reports a rejected
 * write as HTTP 200 with a non-2xx `status` inside. Reading the envelope as if it were the record
 * is what left `data.id` undefined on a create, which lead conversion read as "the account was not
 * created" — so it stopped after creating the Account and never made the Contact or Opportunity.
 */
describe('unwrapEnvelope', () => {
  const account = { id: 'f9852273-a511-49d5-c60d-08df1e61940f', description: 'test' };

  it('returns the record from inside the envelope, so its id is reachable', () => {
    const body = { status: 200, title: null, data: account, errors: {}, lookupsV2: [] };
    expect(unwrapEnvelope<typeof account>(body)).toEqual(account);
    expect(unwrapEnvelope<typeof account>(body).id).toBe(account.id);
  });

  it('throws on a rejection the BFF sent as HTTP 200, instead of reading it as a success', () => {
    const body = {
      status: 400, title: 'ValidationException', data: null,
      errors: { FirstName: "'First Name' must not be empty." },
    };
    expect(() => unwrapEnvelope(body)).toThrowMatching((e: any) =>
      e.status === 400 && e.error.errors.FirstName.includes('First Name'));
  });

  it('passes a response that is not an envelope through untouched', () => {
    expect(unwrapEnvelope(account)).toEqual(account);
    expect(unwrapEnvelope({ items: [account] })).toEqual({ items: [account] });
    expect(unwrapEnvelope([account])).toEqual([account]);
  });

  it('leaves null, undefined and primitives alone', () => {
    expect(unwrapEnvelope(null)).toBeNull();
    expect(unwrapEnvelope(undefined)).toBeUndefined();
    expect(unwrapEnvelope('ok')).toBe('ok');
  });

  it('treats an envelope with no status as a success, since only a failure sets one', () => {
    expect(unwrapEnvelope({ data: account, errors: {} })).toEqual(account);
  });

  it('does not mistake a record that happens to have a data field for an envelope', () => {
    const record = { id: '1', data: 'some field the record itself carries' };
    expect(unwrapEnvelope(record)).toEqual(record);
  });
});

/**
 * The lookups go through a plain http.post and used to read `body.items`, which is one level too
 * high: the rows are at `body.data.items`. The miss was silent — `?? []` made it an empty list —
 * so the Lead Status dropdown came up empty ("the lead states could not be loaded") and lead
 * conversion refused to create the Opportunity ("the tenant has no Opportunity Stage"), with the
 * rows present in the response all along.
 */
describe('unwrapItems', () => {
  const stages = [{ id: '1', description: 'Qualify' }, { id: '2', description: 'Closed Won' }];

  it('reads the rows from inside the envelope', () => {
    expect(unwrapItems({ status: 200, data: { items: stages }, errors: {} })).toEqual(stages);
  });

  it('still reads a bare { items } and a bare array, for a route with no envelope', () => {
    expect(unwrapItems({ items: stages })).toEqual(stages);
    expect(unwrapItems(stages)).toEqual(stages);
  });

  it('returns an empty list for an empty or missing body rather than throwing', () => {
    expect(unwrapItems(null)).toEqual([]);
    expect(unwrapItems(undefined)).toEqual([]);
    expect(unwrapItems({ status: 200, data: null, errors: {} })).toEqual([]);
  });

  it('throws on a rejection the BFF sent as HTTP 200, so the caller does not read it as empty', () => {
    expect(() => unwrapItems({ status: 403, data: null, errors: { x: 'denied' } })).toThrow();
  });
});
