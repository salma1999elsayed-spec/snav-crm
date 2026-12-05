import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [HeaderComponent],
      // The launcher button and the language, notification and user menus are not under test here.
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  it('lays out the apps launcher, then the logo, in .header-left', () => {
    const left = element.querySelector('.header-left.d-flex.gap-3.align-items-center')!;
    expect(left).toBeTruthy();
    expect(Array.from(left.children).map(c => c.tagName.toLowerCase())).toEqual(['p-button', 'a']);
    expect(left.querySelector('a .header-logo')).toBeTruthy();
  });

  it('shows the SNav logo as staging does', () => {
    const logo = element.querySelector('img.header-logo') as HTMLImageElement;
    expect(logo.getAttribute('src')).toBe('assets/images/logo/full-logo.svg');
    expect(logo.alt).toBe('SNav');
    expect(element.querySelectorAll('img').length).toBe(1);
    expect(element.innerHTML.toLowerCase()).not.toContain('gnav');
  });
});
