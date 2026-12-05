import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CrmActivityToolbarComponent } from './crm-activity-toolbar.component';
import { CrmCommunicationActionsComponent } from './crm-communication-actions.component';

@Component({
  standalone: true,
  imports: [CrmCommunicationActionsComponent],
  template: `<crm-communication-actions [emails]="emails" [requireEmail]="requireEmail"
    (compose)="composed = composed + 1"></crm-communication-actions>`,
})
class ActionsHost {
  emails: string | string[] = '';
  requireEmail = true;
  composed = 0;
}

@Component({
  standalone: true,
  imports: [CrmActivityToolbarComponent],
  template: `<crm-activity-toolbar [emails]="emails" (email)="emailed = emailed + 1"></crm-activity-toolbar>`,
})
class ToolbarHost {
  emails: string | string[] = '';
  emailed = 0;
}

describe('Email button without a valid address', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ActionsHost, ToolbarHost, NoopAnimationsModule] });
  });

  const main = (element: HTMLElement) => element.querySelector('.cca-main') as HTMLButtonElement;

  it('is disabled, says why, and does nothing when the page requires an address', () => {
    const fixture = TestBed.createComponent(ActionsHost);
    fixture.componentInstance.emails = ['not an email', ''];
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;

    expect(main(element).disabled).toBeTrue();
    expect(element.querySelector('.cca')!.getAttribute('title')).toBe('No email address');
    const actions: CrmCommunicationActionsComponent = fixture.debugElement.children[0].componentInstance;
    actions.onMain();
    expect(fixture.componentInstance.composed).toBe(0);
  });

  it('turns back on as soon as there is a valid address', () => {
    const fixture = TestBed.createComponent(ActionsHost);
    fixture.componentInstance.emails = 'mary@veynor.example';
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;

    expect(main(element).disabled).toBeFalse();
    expect(element.querySelector('.cca')!.getAttribute('title')).toBeNull();
    main(element).click();
    expect(fixture.componentInstance.composed).toBe(1);
  });

  it('stays enabled where the page does not require an address, as list headers do', () => {
    const fixture = TestBed.createComponent(ActionsHost);
    fixture.componentInstance.requireEmail = false;
    fixture.detectChanges();

    expect(main(fixture.nativeElement).disabled).toBeFalse();
    main(fixture.nativeElement).click();
    expect(fixture.componentInstance.composed).toBe(1);
  });

  it('is required on the detail-page activity toolbar', () => {
    const fixture = TestBed.createComponent(ToolbarHost);
    fixture.detectChanges();
    expect(main(fixture.nativeElement).disabled).toBeTrue();

    fixture.componentInstance.emails = 'omar@veynor.example';
    fixture.detectChanges();
    expect(main(fixture.nativeElement).disabled).toBeFalse();
    main(fixture.nativeElement).click();
    expect(fixture.componentInstance.emailed).toBe(1);
  });
});
