import { Routes } from '@angular/router';
import { CampaignsComponent } from './campaigns/campaigns.component';
import { CampaignDetailComponent } from './campaign-detail/campaign-detail.component';
import { CampaignHierarchyComponent } from './campaign-hierarchy/campaign-hierarchy.component';
import { CampaignAttachmentsComponent } from './campaign-attachments/campaign-attachments.component';

export const CAMPAIGNS_ROUTES: Routes = [
  { path: 'campaigns', component: CampaignsComponent, data: { breadcrumb: 'Campaigns' } },
  { path: 'campaigns/:id', component: CampaignDetailComponent, data: { breadcrumb: 'Campaign' } },
  { path: 'campaigns/:id/hierarchy', component: CampaignHierarchyComponent, data: { breadcrumb: 'Campaign Hierarchy' } },
  { path: 'campaigns/:id/attachments', component: CampaignAttachmentsComponent, data: { breadcrumb: 'Campaign Files' } },
];
