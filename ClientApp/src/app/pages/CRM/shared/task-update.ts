/**
 * The fields UpdateTaskRequest declares (gnav-protos task-v1-dto.proto), in the BFF's camelCase.
 * Tasks has no entry in the generated API contract, so the list is kept here.
 */
const TASK_UPDATE_FIELDS = [
  'id', 'code', 'description', 'arabicDescription', 'assignedTo', 'deliveryDate', 'taskPriorityId',
  'activityId', 'attachedFile', 'attachedFileName', 'status', 'callDisposition', 'completedDateTime',
  'leadId', 'contactId', 'accountId', 'opportunityId', 'caseId', 'parentTaskId',
] as const;

/**
 * The body for PUT Tasks/v1: the task as the server sent it with `changes` applied, limited to the
 * fields the request declares, and with no nulls.
 *
 * The gateway cannot set null on a proto string field: a task sent back as the GET returned it
 * (caseId: null, leadId: null, ...) failed whole, with "Error setting value to 'CaseId'" for
 * every empty link, so marking a task Done or editing it was refused. A field left out is unset,
 * and UpdateTask keeps the stored value for an unset link, status or completion date.
 */
export function taskUpdateBody(current: Record<string, any> | null | undefined, changes: Record<string, any>): Record<string, unknown> {
  const merged: Record<string, any> = { ...(current || {}), ...changes };
  const body: Record<string, unknown> = {};
  for (const field of TASK_UPDATE_FIELDS) {
    const value = merged[field];
    if (value === null || value === undefined) { continue; }
    if (value instanceof Date) {
      if (!isNaN(value.getTime())) { body[field] = value.toISOString(); }
      continue;
    }
    // A lookup the server returned as an object is not what the request takes.
    if (typeof value === 'object' && !(field === 'deliveryDate' || field === 'completedDateTime')) { continue; }
    body[field] = value;
  }
  return body;
}
