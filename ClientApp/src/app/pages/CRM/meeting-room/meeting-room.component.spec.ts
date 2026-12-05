import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../permission/permission.testing';

import { MeetingRoomComponent } from './meeting-room.component';

describe('MeetingRoomComponent', () => {
  let component: MeetingRoomComponent;
  let fixture: ComponentFixture<MeetingRoomComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MeetingRoomComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MeetingRoomComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('says on the page, not in a browser alert, when the link names no room', () => {
    spyOn(window, 'alert');
    component.initializeJitsi(null, null);
    fixture.detectChanges();
    expect(window.alert).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-test=meeting-room-notice]')?.textContent).toContain('names no room');
  });
});
