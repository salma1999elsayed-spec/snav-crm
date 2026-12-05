import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CampaignHierarchyComponent } from './campaign-hierarchy.component';

describe('CampaignHierarchyComponent', () => {
  let component: CampaignHierarchyComponent;
  let fixture: ComponentFixture<CampaignHierarchyComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampaignHierarchyComponent],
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

    fixture = TestBed.createComponent(CampaignHierarchyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the cents of the rolled-up costs', () => {
    component.allCampaigns = [{ id: 'c1', name: 'Expo', budgetedCost: 1000.25, actualCost: 750.75 }];
    component.hierarchyTree = [{ id: 'c1', name: 'Expo', children: [] }];
    component.loading = false;
    component.error = '';
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('$1,000.25');
    expect(text).toContain('$750.75');
  });
});
