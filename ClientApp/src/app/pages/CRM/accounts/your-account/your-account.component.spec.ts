import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { YourAccountComponent } from './your-account.component';

describe('YourAccountComponent', () => {
  let component: YourAccountComponent;
  let fixture: ComponentFixture<YourAccountComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [YourAccountComponent],
      providers: [provideNoopAnimations()],
    })
    .compileComponents();

    fixture = TestBed.createComponent(YourAccountComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  const text = () => (document.body.textContent || '').replace(/\s+/g, ' ');
  const toSummary = () => {
    component.openDialog();
    component.selectPlan(component.plans[0]);
    component.goToStep2();
    component.userCount = 5;
    component.goToSummary();
    fixture.detectChanges();
  };

  it('invites to look at the plans, and promises no purchase', () => {
    const button = fixture.nativeElement.querySelector('.ya-btn--primary') as HTMLButtonElement;
    expect(button.textContent).toContain('View Plans');
    expect(fixture.nativeElement.textContent).not.toContain('Buy Now');
  });

  it('still lets the plans and the user count be compared', () => {
    toSummary();
    expect(component.currentStep).toBe(3);
    expect(component.annualSubtotal).toBe(5 * component.plans[0].annualPrice * 12);
    expect(text()).toContain('CRM Starter');
    component.goBack();
    expect(component.currentStep).toBe(2);
  });

  it('says on the last step that nothing can be paid, with no card field and no claim of success', () => {
    toSummary();
    expect(document.querySelector('[data-test="payment-notice"]')!.textContent).toContain('Online payment is not available yet. Nothing has been charged.');
    expect(document.querySelectorAll('.ya-dialog-wrap input').length).toBe(0);
    for (const claim of ['Card Number', 'CVV', 'Cardholder', 'Expiry', 'Complete Purchase', 'Subscription Activated', 'now active', 'Your payment information']) {
      expect(text()).withContext(claim).not.toContain(claim);
    }
    component.showDialog = false;
    fixture.detectChanges();
  });

  it('keeps nothing that could claim a payment', () => {
    for (const member of ['checkout', 'isCheckoutValid', 'processPayment', 'isSuccess', 'isSubscribed']) {
      expect(member in component).withContext(member).toBeFalse();
    }
  });
});
