import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CrmActivityToolbarComponent } from './crm-activity-toolbar.component';
import { CrmCommunicationActionsComponent } from './crm-communication-actions.component';

@Component({
  standalone: true,
  imports: [CrmActivityToolbarComponent],
  template: `
    <crm-activity-toolbar [emails]="emails" subject="Regarding Veynor"
      (email)="log.push('email')" (call)="log.push('call')" (meeting)="log.push('meeting')"
      (task)="log.push('task')"></crm-activity-toolbar>
  `,
})
class HostComponent {
  emails = 'mary@veynor.example';
  log: string[] = [];
}

describe('CrmActivityToolbarComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent, CrmActivityToolbarComponent, NoopAnimationsModule] });
  });

  function mountHost() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return { fixture, el };
  }

  it('shows Email, Log Call, Meeting and Task in one toolbar, in that order', () => {
    const { el } = mountHost();
    const toolbar = el.querySelector('[role="toolbar"]')!;
    expect(toolbar).toBeTruthy();
    expect(toolbar.querySelector('.cca-main')!.textContent!.trim()).toBe('Email');
    expect(Array.from(toolbar.querySelectorAll('.cat-btn')).map(b => b.textContent!.trim()))
      .toEqual(['Log Call', 'Meeting', 'Task']);
  });

  it('gives Email and every other action the same height, border, corners, type and top edge', () => {
    const { el } = mountHost();
    const email = el.querySelector('.cca') as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('.cat-btn')) as HTMLElement[];
    const emailStyle = getComputedStyle(email);
    const emailLabel = getComputedStyle(el.querySelector('.cca-main') as HTMLElement);
    const emailBox = email.getBoundingClientRect();

    expect(emailBox.height).toBe(32);
    expect(buttons.length).toBe(3);
    for (const button of buttons) {
      const style = getComputedStyle(button);
      const box = button.getBoundingClientRect();
      expect(box.height).toBe(emailBox.height);
      expect(box.top).toBe(emailBox.top);
      expect(style.borderTopWidth).toBe(emailStyle.borderTopWidth);
      expect(style.borderTopColor).toBe(emailStyle.borderTopColor);
      expect(style.borderTopLeftRadius).toBe(emailStyle.borderTopLeftRadius);
      expect(style.backgroundColor).toBe(emailStyle.backgroundColor);
      expect(style.fontSize).toBe(emailLabel.fontSize);
      expect(style.fontWeight).toBe(emailLabel.fontWeight);
      expect(style.color).toBe(emailLabel.color);
    }
  });

  it('keeps the actions on one row that scrolls sideways when the column is narrow', () => {
    const { el } = mountHost();
    (el.querySelector('crm-activity-toolbar') as HTMLElement).style.width = '200px';
    const toolbar = el.querySelector('[role="toolbar"]') as HTMLElement;
    const tops = Array.from(toolbar.children).map(c => (c as HTMLElement).getBoundingClientRect().top);
    expect(new Set(tops).size).toBe(1);
    expect(getComputedStyle(toolbar).overflowX).toBe('auto');
    expect(toolbar.scrollWidth).toBeGreaterThan(toolbar.clientWidth);
  });

  it('emits email, call, meeting and task from their buttons', () => {
    const { fixture, el } = mountHost();
    (el.querySelector('.cca-main') as HTMLElement).click();
    (Array.from(el.querySelectorAll('.cat-btn')) as HTMLElement[]).forEach(b => b.click());
    expect(fixture.componentInstance.log).toEqual(['email', 'call', 'meeting', 'task']);
  });

  it('opens Outlook from Email when the page does not handle email itself', () => {
    const fixture = TestBed.createComponent(CrmActivityToolbarComponent);
    fixture.componentRef.setInput('emails', 'mary@veynor.example');
    fixture.componentRef.setInput('subject', 'Regarding Veynor');
    fixture.detectChanges();
    const communication: CrmCommunicationActionsComponent =
      fixture.debugElement.query(By.directive(CrmCommunicationActionsComponent)).componentInstance;
    const open = spyOn(communication, 'openUrl');

    (fixture.nativeElement.querySelector('.cca-main') as HTMLElement).click();

    expect(open).toHaveBeenCalledWith(jasmine.stringContaining('mailto:mary@veynor.example'));
  });
});
