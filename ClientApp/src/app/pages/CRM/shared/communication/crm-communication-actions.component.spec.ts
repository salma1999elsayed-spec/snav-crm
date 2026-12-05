import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CrmCommunicationActionsComponent } from './crm-communication-actions.component';

@Component({
  standalone: true,
  imports: [CrmCommunicationActionsComponent],
  template: `<crm-communication-actions [emails]="emails" subject="Veynor deal" (compose)="composed = composed + 1"></crm-communication-actions>`,
})
class HostComponent {
  emails: any = ['mary@veynor.example', 'omar@veynor.example'];
  composed = 0;
}

describe('CrmCommunicationActionsComponent', () => {
  let component: CrmCommunicationActionsComponent;
  let fixture: ComponentFixture<CrmCommunicationActionsComponent>;
  let opened: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CrmCommunicationActionsComponent, HostComponent, NoopAnimationsModule] });
    fixture = TestBed.createComponent(CrmCommunicationActionsComponent);
    component = fixture.componentInstance;
    opened = [];
    spyOn(component, 'openUrl').and.callFake((url: string) => { opened.push(url); });
  });

  it('opens Outlook with every recipient and the subject', () => {
    component.emails = ['mary@veynor.example', 'omar@veynor.example'];
    component.subject = 'Veynor deal';
    component.openOutlook();
    expect(opened).toEqual(['mailto:mary@veynor.example,omar@veynor.example?subject=Veynor%20deal']);
  });

  it('opens a Teams chat in the app, or on the web', () => {
    component.emails = 'mary@veynor.example';
    component.openTeams(false);
    component.openTeams(true);
    expect(opened).toEqual([
      'msteams:/l/chat/0/0?users=mary@veynor.example',
      'https://teams.microsoft.com/l/chat/0/0?users=mary@veynor.example',
    ]);
  });

  it('does nothing and says so when there is no valid email address', () => {
    component.emails = ['', null, 'not an email'];
    fixture.detectChanges();

    component.openOutlook();
    component.openTeams(false);
    component.onMain();

    expect(opened).toEqual([]);
    expect(component.hasEmail).toBeFalse();
    expect(component.recipientText).toBe('No email address');
  });

  it('names one recipient, and counts several', () => {
    component.emails = 'mary@veynor.example';
    expect(component.recipientText).toBe('mary@veynor.example');
    component.emails = ['a@x.example', 'b@x.example', 'a@x.example'];
    expect(component.recipientText).toBe('2 recipients');
  });

  it('opens Outlook from the main button when the page has no email dialog of its own', () => {
    component.emails = 'mary@veynor.example';
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.cca-main')!.click();
    expect(opened).toEqual(['mailto:mary@veynor.example']);
  });

  it("lets the page open its own email dialog from the main button", () => {
    const host = TestBed.createComponent(HostComponent);
    host.detectChanges();
    const actions = host.debugElement.children[0].componentInstance as CrmCommunicationActionsComponent;
    const hostOpened = spyOn(actions, 'openUrl');

    (host.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.cca-main')!.click();

    expect(host.componentInstance.composed).toBe(1);
    expect(hostOpened).not.toHaveBeenCalled();
    expect(actions.recipientText).toBe('2 recipients');
  });
});
