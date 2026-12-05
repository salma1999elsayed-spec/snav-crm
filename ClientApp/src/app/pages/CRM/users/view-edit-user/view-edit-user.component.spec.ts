import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';
import { UsersModule } from '../users.module';

import { ViewEditUserComponent } from './view-edit-user.component';

describe('ViewEditUserComponent', () => {
  let component: ViewEditUserComponent;
  let fixture: ComponentFixture<ViewEditUserComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      // Declared by UsersModule, so the test compiles it with that module's real imports.
      imports: [UsersModule],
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

    fixture = TestBed.createComponent(ViewEditUserComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
