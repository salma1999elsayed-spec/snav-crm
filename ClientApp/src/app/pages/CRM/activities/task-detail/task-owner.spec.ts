import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { convertToParamMap } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';

import { ownerOf } from './task-detail.component';
import { taskBreadcrumbResolver } from './task-breadcrumb.resolver';
import { ActivitiesService } from '../activities.service';

const USER = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';

describe('ownerOf', () => {
  it('is the assignee, else the user who created it: an activity is never unassigned', () => {
    expect(ownerOf({ assignedTo: USER, createdBy: CREATOR })).toBe(USER);
    expect(ownerOf({ assignedTo: '', createdBy: CREATOR })).toBe(CREATOR);
    expect(ownerOf({ assignedTo: { id: USER } })).toBe(USER);
  });
});

describe('taskBreadcrumbResolver', () => {
  const ID = '33333333-3333-4333-8333-333333333333';
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    http = TestBed.inject(HttpTestingController);
  });

  const resolve = () => TestBed.runInInjectionContext(() =>
    taskBreadcrumbResolver({ paramMap: convertToParamMap({ id: ID }) } as any, {} as any)) as Observable<string>;

  it('names a call Call Details and hands the task it read to the page', async () => {
    const label = firstValueFrom(resolve());
    http.expectOne(r => r.url.endsWith(`Tasks/v1/${ID}`)).flush({ status: 200, data: { id: ID, callDisposition: 'Logged' } });
    expect(await label).toBe('Call Details');

    let body: any;
    TestBed.inject(ActivitiesService).taskForPage(ID).subscribe(b => body = b);
    expect(body.data.id).toBe(ID);
    http.verify();
  });

  it('names a task Task Details, and falls back to Activity Details when it cannot be read', async () => {
    const task = firstValueFrom(resolve());
    http.expectOne(r => r.url.endsWith(`Tasks/v1/${ID}`)).flush({ status: 200, data: { id: ID, taskSubtype: 'Task' } });
    expect(await task).toBe('Task Details');

    const failed = firstValueFrom(resolve());
    http.expectOne(r => r.url.endsWith(`Tasks/v1/${ID}`)).flush('x', { status: 500, statusText: 'Error' });
    expect(await failed).toBe('Activity Details');
  });
});
