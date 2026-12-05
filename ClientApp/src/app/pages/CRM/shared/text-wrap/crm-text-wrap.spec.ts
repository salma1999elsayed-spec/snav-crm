import { DOCUMENT } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ensureCrmTextWrapStyles, provideCrmTextWrap } from './crm-text-wrap';

@Component({
  standalone: true,
  template: `<div style="width:120px"><div class="crm-text-wrap" style="white-space:nowrap">{{ text }}</div></div>`,
})
class NoteHostComponent {
  text = 'line one\nhttps://example.com/' + 'a'.repeat(200);
}

describe('CRM text wrapping', () => {
  const styleTag = () => document.getElementById('crm-text-wrap-styles');

  afterEach(() => styleTag()?.remove());

  it('adds its rules to the document once, however many modules ask', () => {
    ensureCrmTextWrapStyles(document);
    ensureCrmTextWrapStyles(document);
    expect(document.querySelectorAll('#crm-text-wrap-styles').length).toBe(1);
  });

  it('keeps typed line breaks and wraps a long unbroken string inside its box, over a component nowrap', () => {
    TestBed.configureTestingModule({ imports: [NoteHostComponent], providers: [provideCrmTextWrap()] });
    TestBed.inject(DOCUMENT);
    const fixture = TestBed.createComponent(NoteHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    expect(styleTag()).not.toBeNull();
    const note = fixture.nativeElement.querySelector('.crm-text-wrap') as HTMLElement;
    const style = getComputedStyle(note);
    expect(style.whiteSpace).toBe('pre-wrap');
    expect(style.overflowWrap).toBe('anywhere');
    expect(note.scrollWidth).toBeLessThanOrEqual(note.clientWidth + 1);
    expect(note.getBoundingClientRect().height).toBeGreaterThan(40);
    fixture.nativeElement.remove();
  });
});
