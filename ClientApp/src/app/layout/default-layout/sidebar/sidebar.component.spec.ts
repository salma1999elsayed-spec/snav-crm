import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RouterModule, provideRouter } from '@angular/router';
import { ContextMenuModule } from 'primeng/contextmenu';
import { TooltipModule } from 'primeng/tooltip';

import { SidebarComponent } from './sidebar.component';

describe('SidebarComponent', () => {
  let component: SidebarComponent;
  let fixture: ComponentFixture<SidebarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      // DefaultLayoutModule declares this with the whole layout shell; the template itself only
      // needs router links, a context menu and tooltips.
      declarations: [SidebarComponent],
      imports: [RouterModule, ContextMenuModule, TooltipModule],
      providers: [provideRouter([]), provideNoopAnimations()],
    }).compileComponents();

    fixture = TestBed.createComponent(SidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('links to the omnichannel inbox at /crm/conversations, and keeps the other entries', () => {
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a.sf-nav-item'));
    const conversations = links.find(a => a.getAttribute('href') === '/crm/conversations');
    expect(conversations).toBeTruthy();
    expect(conversations!.textContent).toContain('Conversations');
    expect(conversations!.querySelector('i')!.className).toContain('pi-comments');
    expect(links.some(a => a.getAttribute('href') === '/crm/leads')).toBeTrue();
    expect(component.navItems.filter(i => i.route === '/crm/conversations').length).toBe(1);
  });

  it('links to the Command Center, right after the Dashboard', () => {
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a.sf-nav-item'));
    const index = links.findIndex(a => a.getAttribute('href') === '/crm/command-center');
    expect(index).toBeGreaterThan(-1);
    expect(links[index].textContent).toContain('Command Center');
    expect(links[index].querySelector('i')!.className).toContain('pi-compass');
    expect(links[index - 1].getAttribute('href')).toBe('/crm/dashboard');
  });
});
