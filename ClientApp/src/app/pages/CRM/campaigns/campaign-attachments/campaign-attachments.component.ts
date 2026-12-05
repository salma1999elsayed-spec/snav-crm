import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

import { CampaignApiService } from '../campaign.service';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';

/**
 * Every file attached to a campaign (campaigns/:id/attachments): the campaign's own attachments on the server
 * (Attachments with a CampaignId), as on its page; the file card reads them, with its own loader and error. The
 * campaign's name is read from the server for the breadcrumb.
 */
@Component({
  selector: 'app-campaign-attachments',
  standalone: true,
  imports: [CommonModule, RouterModule, ButtonModule, ToastModule, CrmRecordFilesComponent],
  providers: [MessageService],
  templateUrl: './campaign-attachments.component.html',
  styleUrl: './campaign-attachments.component.scss'
})
export class CampaignAttachmentsComponent implements OnInit {
  campaign: any = null;
  campaignId = '';

  private destroyRef = inject(DestroyRef);

  constructor(
    public router: Router,
    private route: ActivatedRoute,
    private campaignApi: CampaignApiService,
  ) { }

  ngOnInit(): void {
    this.campaignId = this.route.snapshot.paramMap.get('id') ?? '';
    // Named from the server; until it answers (or if it cannot) the breadcrumb says "Campaign".
    this.campaignApi.getCampaign(this.campaignId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: campaign => { this.campaign = campaign; },
      error: () => { this.campaign = null; },
    });
  }

  goBack(): void {
    this.router.navigate(['/crm/leads/campaigns', this.campaignId]);
  }
}
