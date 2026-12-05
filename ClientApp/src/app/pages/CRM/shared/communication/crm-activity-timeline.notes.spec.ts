import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { CrmActivityTimelineComponent, CrmTimelineActivity } from './crm-activity-timeline.component';

/** Long meeting notes: one unbroken run, a long link, and line breaks the user typed. */
const NOTES = `${'Agreed'.repeat(80)}\nSecond line https://example.com/${'path/'.repeat(40)}\n\nThird line`;

describe('Meeting notes wrap', () => {
  let fixture: ComponentFixture<CrmActivityTimelineComponent>;
  let component: CrmActivityTimelineComponent;
  const meeting: CrmTimelineActivity = { id: 'm1', kind: 'meeting', title: 'Kick-off', date: '2026-10-20T10:00:00Z', notes: NOTES };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmActivityTimelineComponent],
      providers: [provideNoopAnimations(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(CrmActivityTimelineComponent);
    component = fixture.componentInstance;
    (fixture.nativeElement as HTMLElement).style.width = '320px';
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('past', [meeting]);
    fixture.detectChanges();
  });

  afterEach(() => {
    component.closeDetail();
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).remove();
  });

  const fits = (el: HTMLElement | null) => {
    expect(el).withContext('the notes are shown').toBeTruthy();
    expect(el!.scrollWidth).withContext('no sideways scroll').toBeLessThanOrEqual(el!.clientWidth + 1);
    expect(el!.getBoundingClientRect().height).withContext('grows downwards').toBeGreaterThan(40);
  };

  it('in the meeting details drawer, keeping the line breaks', async () => {
    component.openDetail(meeting);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const notes = document.querySelector('.cat-drawer-notes') as HTMLElement;
    fits(notes);
    expect(getComputedStyle(notes).whiteSpace).toBe('pre-wrap');
    const content = document.querySelector('.cat-detail-sidebar .p-sidebar-content') as HTMLElement;
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth + 1);
  });

  it('on the activity card, in full: no cut to two lines', () => {
    fits(fixture.nativeElement.querySelector('.cat-notes-text'));
  });
});

describe('A read-only timeline (a converted lead)', () => {
  let fixture: ComponentFixture<CrmActivityTimelineComponent>;
  let component: CrmActivityTimelineComponent;
  const task: CrmTimelineActivity = {
    id: 't1', kind: 'task', title: 'Send brochure', date: '2030-01-01T10:00:00Z', canComplete: true,
    origin: 'Converted Lead - Mona Adel',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmActivityTimelineComponent],
      providers: [provideNoopAnimations(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(CrmActivityTimelineComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('upcoming', [task]);
  });

  it('shows each activity\'s origin', () => {
    fixture.detectChanges();
    const origin = fixture.nativeElement.querySelector('.cat-origin') as HTMLElement;
    expect(origin.textContent!.trim()).toBe('Origin: Converted Lead - Mona Adel');
    expect(origin.classList).toContain('cat-origin-lead');
  });

  it('offers no completing and no follow-ups', () => {
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cat-checkbox')).toBeNull();
    component.openRowMenu(new MouseEvent('click'), task, false);
    expect(component.rowMenuItems.map(i => i.label)).toEqual(['View Details']);

    fixture.componentRef.setInput('readOnly', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cat-checkbox')).not.toBeNull();
  });
});
