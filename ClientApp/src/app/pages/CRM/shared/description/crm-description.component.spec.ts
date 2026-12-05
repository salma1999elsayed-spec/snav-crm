import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';

import { CrmDescriptionComponent } from './crm-description.component';

@Component({
  standalone: true,
  imports: [CrmDescriptionComponent],
  template: `<div style="width: 200px"><crm-description [text]="text" placeholder="None."></crm-description></div>`,
})
class HostComponent {
  text: string | null = null;
}

@Component({
  standalone: true,
  imports: [CrmDescriptionComponent],
  template: '<div style="width: 200px"><crm-description rich [lines]="2">See <a href="https://example.com">the brief</a> {{ more }}</crm-description></div>',
})
class RichHostComponent {
  more = '';
}

describe('CrmDescriptionComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const field = () => fixture.nativeElement.querySelector('.crm-description-field') as HTMLElement;
  const toggle = () => fixture.nativeElement.querySelector('.crm-description-toggle') as HTMLButtonElement | null;

  function show(text: string | null): void {
    fixture.componentInstance.text = text;
    fixture.detectChanges();
    flush();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
  });

  afterEach(() => fixture.nativeElement.remove());

  it('shows the placeholder, and no toggle, when there is no text', fakeAsync(() => {
    show('   ');
    expect(field().textContent).toBe('None.');
    expect(toggle()).toBeNull();
  }));

  it('wraps and keeps line breaks, with no toggle for a short text', fakeAsync(() => {
    show('Line one\nLine two');
    const style = getComputedStyle(field());
    expect(style.whiteSpace).toBe('pre-line');
    expect(style.wordBreak).toBe('break-word');
    expect(field().textContent).toBe('Line one\nLine two');
    expect(toggle()).toBeNull();
  }));

  it('folds a text longer than three lines, and Show more / Show less unfold and fold it', fakeAsync(() => {
    show(Array.from({ length: 8 }, (_, i) => 'Line ' + (i + 1)).join('\n'));
    expect(field().classList).toContain('crm-description-field--clamped');
    expect(toggle()?.textContent?.trim()).toBe('Show more');

    toggle()!.click();
    fixture.detectChanges();
    expect(field().classList).not.toContain('crm-description-field--clamped');
    expect(toggle()?.textContent?.trim()).toBe('Show less');

    toggle()!.click();
    fixture.detectChanges();
    expect(field().classList).toContain('crm-description-field--clamped');
    expect(toggle()?.textContent?.trim()).toBe('Show more');
  }));

  it('shows the whole text as a tooltip while folded, and none when it all shows', fakeAsync(() => {
    const long = Array.from({ length: 8 }, (_, i) => 'Line ' + (i + 1)).join('\n');
    show(long);
    expect(field().title).toBe(long);

    toggle()!.click();
    fixture.detectChanges();
    expect(field().hasAttribute('title')).toBeFalse();

    show('Short');
    expect(field().hasAttribute('title')).toBeFalse();
  }));

  it('cuts a very long tooltip, leaving the rest to Show more', fakeAsync(() => {
    show('x'.repeat(3000));
    expect(field().title.length).toBe(1001);
    expect(field().title.endsWith('…')).toBeTrue();
  }));

  it('folds projected text with links (rich), keeping the links, and measures it again when it changes', async () => {
    const settle = () => new Promise(resolve => setTimeout(resolve, 20));
    const rich = TestBed.createComponent(RichHostComponent);
    document.body.appendChild(rich.nativeElement);
    rich.detectChanges();
    await settle();
    rich.detectChanges();
    const body = rich.nativeElement.querySelector('.crm-description-field') as HTMLElement;
    expect(body.querySelector('a')!.getAttribute('href')).toBe('https://example.com');
    expect(rich.nativeElement.querySelector('.crm-description-toggle')).toBeNull();

    rich.componentInstance.more = 'and the notes '.repeat(40);
    rich.detectChanges();
    await settle();
    rich.detectChanges();
    expect(rich.nativeElement.querySelector('.crm-description-toggle')?.textContent?.trim()).toBe('Show more');
    expect(body.title).toContain('See the brief and the notes');
    rich.nativeElement.remove();
  });
});
