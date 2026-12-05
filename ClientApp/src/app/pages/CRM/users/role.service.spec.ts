import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { CrmRole, RoleService, roleTree } from './role.service';

describe('RoleService', () => {
  let service: RoleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(RoleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists, creates and deletes roles', () => {
    let roles: CrmRole[] | null = null;
    service.list().subscribe(r => roles = r);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('Roles/v1/all'))
      .flush({ status: 200, data: { items: [{ id: 'r1', name: 'CEO', parentRoleId: null }] } });
    expect(roles!).toEqual([{ id: 'r1', name: 'CEO', parentRoleId: '' }]);

    service.create(' Sales Manager ', 'r1').subscribe();
    const add = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Roles/v1/'));
    expect(add.request.body).toEqual({ name: 'Sales Manager', parentRoleId: 'r1' });
    add.flush({ status: 200, data: { id: 'r2', name: 'Sales Manager', parentRoleId: 'r1' } });

    let error = '';
    service.delete('r1').subscribe({ error: (e: Error) => error = e.message });
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('Roles/v1/r1'))
      .flush({ status: 400, title: 'Other roles report to this one. Delete or move them first.' });
    expect(error).toContain('Other roles report to this one');
  });

  it('reads no roles, without failing, when the gateway has no route yet', () => {
    let roles: CrmRole[] | null | undefined;
    service.list().subscribe(r => roles = r);
    http.expectOne(r => r.url.endsWith('Roles/v1/all')).flush('', { status: 404, statusText: 'Not Found' });
    expect(roles).toBeNull();
  });

  it('orders roles as a tree under their parents, a role with a missing parent at the top', () => {
    const tree = roleTree([
      { id: 'r3', name: 'Sales Rep', parentRoleId: 'r2' },
      { id: 'r2', name: 'Sales Manager', parentRoleId: 'r1' },
      { id: 'r1', name: 'CEO', parentRoleId: '' },
      { id: 'r4', name: 'Auditor', parentRoleId: 'gone' },
    ]);
    expect(tree.map(r => [r.name, r.depth])).toEqual([['Auditor', 0], ['CEO', 0], ['Sales Manager', 1], ['Sales Rep', 2]]);
  });
});
