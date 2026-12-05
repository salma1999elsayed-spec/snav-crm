import { taskUpdateBody } from './task-update';

describe('taskUpdateBody', () => {
  // A task as GET Tasks/v1/{id} returns it: empty links are null, and a lookup comes as an object.
  const server = {
    id: 't-1', code: 'T-1', description: 'Call back', assignedTo: 'u-1', status: 'Not Started',
    deliveryDate: '2026-10-14T09:00:00Z', taskPriorityId: 'p-1', leadId: 'l-1',
    caseId: null, accountId: null, contactId: null, activityId: null, parentTaskId: null,
    opportunityId: null, callDisposition: null, completedDateTime: null,
    taskPriority: { id: 'p-1', text: 'High' }, createdAt: '2026-10-13T08:00:00Z',
  };

  it('sends no nulls: the gateway refuses null on every string field ("Error setting value to CaseId")', () => {
    const body = taskUpdateBody(server, { status: 'Completed', completedDateTime: '2026-10-14T10:00:00Z' });
    expect(Object.values(body)).not.toContain(null);
    expect(body).toEqual({
      id: 't-1', code: 'T-1', description: 'Call back', assignedTo: 'u-1', status: 'Completed',
      deliveryDate: '2026-10-14T09:00:00Z', taskPriorityId: 'p-1', leadId: 'l-1', completedDateTime: '2026-10-14T10:00:00Z',
    });
  });

  it('sends only the fields UpdateTaskRequest declares', () => {
    const body = taskUpdateBody(server, {});
    expect(body['taskPriority']).toBeUndefined();
    expect(body['createdAt']).toBeUndefined();
  });

  it('turns a Date into an ISO timestamp', () => {
    expect(taskUpdateBody(null, { id: 't-1', deliveryDate: new Date(Date.UTC(2026, 9, 14)) })['deliveryDate'])
      .toBe('2026-10-14T00:00:00.000Z');
  });
});
