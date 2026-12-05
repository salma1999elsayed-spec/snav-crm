/** The fields of UpdateActivityRequest; the gateway refuses any other (additionalProperties: false). */
const ACTIVITY_TEXT_FIELDS = ['id', 'code', 'description', 'arabicDescription', 'activityTypeId', 'activityStateId',
  'activityPriorityId', 'accountId', 'subject', 'agenda', 'summary', 'result', 'interest', 'nextSteps', 'actionPoints',
  'attachedFile', 'attachedFileName', 'opportunityId', 'parentTaskId'] as const;
const ACTIVITY_DATE_FIELDS = ['startDateTime', 'endDateTime', 'nextIntermediateDate'] as const;

/**
 * An UpdateActivityRequest body from a form, or from the server's copy of the meeting merged with it.
 * That copy holds nulls (a meeting with no opportunity) and fields the request does not declare, and
 * the gateway refused the whole save: "The req field is required. Error setting value to
 * 'OpportunityId'". A missing text is sent blank (the server reads it as none), a lookup by its id,
 * a missing date is left out.
 */
export function activityUpdateBody(source: Record<string, any>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const text = (v: any): string => v == null ? '' : typeof v === 'object' ? String(v.id ?? v.value ?? '') : String(v);
  ACTIVITY_TEXT_FIELDS.forEach(field => { body[field] = text(source[field]); });
  ACTIVITY_DATE_FIELDS.forEach(field => {
    const v = source[field];
    if (v == null || v === '') { return; }
    const date = v instanceof Date ? v : new Date(v);
    if (!isNaN(date.getTime())) { body[field] = date.toISOString(); }
  });
  body['allDay'] = !!source['allDay'];
  return body;
}
