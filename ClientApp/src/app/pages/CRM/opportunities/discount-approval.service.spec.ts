import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { DiscountApprovalRequest, DiscountApprovalService } from './discount-approval.service';

describe('DiscountApprovalService', () => {
  let service: DiscountApprovalService;
  let http: HttpTestingController;
  const OPP = '00000000-0000-4000-8000-0000000000e1';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(DiscountApprovalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("reads whether the signed-in user may decide, and leaves it unknown when the gateway doesn't say", () => {
    let list: DiscountApprovalRequest[] | null = null;
    service.forOpportunity(OPP).subscribe(l => list = l);
    http.expectOne(r => r.url.endsWith('DiscountApprovals/v1/GetAll')).flush({
      status: 200,
      data: { items: [
        { id: 'a1', opportunityId: OPP, discountPercent: 20, status: 'Pending', canDecide: false },
        { id: 'a2', opportunityId: OPP, discountPercent: 25, status: 'Pending', canDecide: true },
        { id: 'a3', opportunityId: OPP, discountPercent: 30, status: 'Pending' },
      ] },
    });
    expect(list!.map(a => a.canDecide)).toEqual([false, true, null]);
  });

  it('reads a cancelled request as cancelled, not as one still waiting, and the line each request is for', () => {
    let list: DiscountApprovalRequest[] | null = null;
    service.forOpportunity(OPP).subscribe(l => list = l);
    http.expectOne(r => r.url.endsWith('DiscountApprovals/v1/GetAll')).flush({
      status: 200,
      data: { items: [
        { id: 'a1', opportunityId: OPP, opportunityProductId: 'line-1', discountPercent: 25, status: 'Cancelled' },
        { id: 'a2', opportunityId: OPP, discountPercent: 20, status: 'Approved' },
      ] },
    });
    expect(list!.map(a => [a.status, a.opportunityProductId])).toEqual([['Cancelled', 'line-1'], ['Approved', '']]);
  });

  it('does not send an approver: the server records whoever is signed in', () => {
    service.decide('a1', false, 'Too deep').subscribe();
    const req = http.expectOne(r => r.url.endsWith('DiscountApprovals/v1/DecideDiscountApproval'));
    expect(req.request.body).toEqual({ id: 'a1', approve: false, comments: 'Too deep' });
    req.flush({ status: 200, data: { id: 'a1', opportunityId: OPP, status: 'Rejected', discountPercent: 20 } });
  });
});
