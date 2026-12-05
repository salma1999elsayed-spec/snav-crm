import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { TaskComment, TaskCommentService } from './task-comment.service';

describe('TaskCommentService', () => {
  let service: TaskCommentService;
  let http: HttpTestingController;
  const TASK = '00000000-0000-4000-8000-0000000000a7';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(TaskCommentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists a task\'s comments with their author and time', () => {
    let comments: TaskComment[] = [];
    service.list(TASK).subscribe(c => comments = c);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('TaskComments/v1/GetAll'));
    expect(req.request.body).toEqual({ taskId: TASK });
    req.flush({ status: 200, data: { items: [
      { id: 'c1', taskId: TASK, comment: 'Called them', createdBy: 'Sara', createdAt: '2026-10-11T09:00:00Z' },
    ] } });
    expect(comments.map(c => [c.id, c.comment, c.author, c.isMine, c.createdAt]))
      .toEqual([['c1', 'Called them', 'Sara', false, '2026-10-11T09:00:00.000Z']]);
  });

  it('lists nothing, without a call, for an id that is not a server id', () => {
    let comments: TaskComment[] | null = null;
    service.list('task-local-1').subscribe(c => comments = c);
    http.expectNone(() => true);
    expect(comments!).toEqual([]);
  });

  it('adds a comment, and reports why the server refused one', () => {
    service.add(TASK, '  Sent the quote  ').subscribe();
    const add = http.expectOne(r => r.method === 'POST' && r.url.endsWith('TaskComments/v1/'));
    expect(add.request.body).toEqual({ taskId: TASK, comment: 'Sent the quote' });
    add.flush({ status: 200, data: { id: 'c2', comment: 'Sent the quote' } });

    let error = '';
    service.delete('c1').subscribe({ error: (e: Error) => error = e.message });
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('TaskComments/v1/c1'))
      .flush({ status: 403, title: 'Only the author can delete a comment.' });
    expect(error).toBe('Only the author can delete a comment.');
  });
});
