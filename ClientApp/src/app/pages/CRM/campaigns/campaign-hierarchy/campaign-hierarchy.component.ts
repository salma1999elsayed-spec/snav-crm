import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { switchMap } from 'rxjs';
import { CampaignApiService, CrmCampaignMember, campaignFailureText } from '../campaign.service';
import { CampaignPerformance, campaignAndDescendants, campaignPerformance } from '../../shared/campaign-attribution';
import { hasResponded } from '../../shared/campaigns/campaign-member-status';
import { TooltipModule } from 'primeng/tooltip';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { ButtonModule } from 'primeng/button';
@Component({
  selector: 'app-campaign-hierarchy',
  templateUrl: './campaign-hierarchy.component.html',
  styleUrl: './campaign-hierarchy.component.scss',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, RouterModule, TooltipModule, ButtonModule]
})
export class CampaignHierarchyComponent implements OnInit {

  campaign: any = null;
  allCampaigns: any[] = [];
  hierarchyTree: any[] = [];
  rootCampaign: any = null;
  hoveredCampaign: any = null;
  /** The campaigns and their members are being read from the server, or why they could not be. */
  loading = false;
  error = '';
  private campaignId = '';
  private readonly destroyRef = inject(DestroyRef);
  private allMembers: CrmCampaignMember[] = [];
  private totals = new Map<string, CampaignPerformance>();

  /** A campaign with all its sub-campaigns: members, responses and costs rolled up the hierarchy. */
  totalsFor(campaign: any): CampaignPerformance {
    let t = this.totals.get(campaign.id);
    if (!t) {
      t = campaignPerformance(campaignAndDescendants(this.allCampaigns, campaign.id), this.allMembers, [], hasResponded);
      this.totals.set(campaign.id, t);
    }
    return t;
  }
  hoverPosition = { x: 0, y: 0 };

  constructor(
    private route: ActivatedRoute,
    public  router: Router,
    private campaignApi: CampaignApiService,
  ) {}

  ngOnInit(): void {
    this.campaignId = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  /**
   * Reads every campaign from the server, then the members of the campaign's whole hierarchy: a loader while it
   * waits, the server's reason with Try again when it cannot.
   */
  load(): void {
    this.loading = true;
    this.error = '';
    this.totals.clear();
    this.campaignApi.listCampaigns().pipe(
      switchMap(list => {
        this.allCampaigns = list;
        this.campaign = list.find(c => c.id === this.campaignId) ?? null;
        if (!this.campaign) { throw { status: 404, error: { title: 'This campaign was not found.' } }; }
        this.rootCampaign = this._findRoot(this.campaign);
        this.hierarchyTree = this._buildTree(this.rootCampaign);
        return this.campaignApi.members({ campaignIds: campaignAndDescendants(list, this.rootCampaign.id).map(c => c.id) });
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: members => {
        this.loading = false;
        this.allMembers = members;
        this.totals.clear();
      },
      error: err => {
        this.loading = false;
        this.hierarchyTree = [];
        this.allMembers = [];
        this.error = campaignFailureText(err, 'The campaign hierarchy could not be read.');
      },
    });
  }

  private _findRoot(campaign: any, seen = new Set<string>()): any {
    if (!campaign.parentCampaignId || seen.has(campaign.id)) return campaign;
    seen.add(campaign.id);
    const parent = this.allCampaigns.find(c => c.id === campaign.parentCampaignId);
    return parent ? this._findRoot(parent, seen) : campaign;
  }
  private _buildTree(campaign: any, seen = new Set<string>()): any[] {
    seen.add(campaign.id);
    const children = this.allCampaigns.filter(
      c => c.parentCampaignId === campaign.id && !seen.has(c.id)
    );
    return [{
      ...campaign,
      isCurrent: campaign.id === this.campaign?.id,
      children:  children.map(child => this._buildTree(child, seen)[0])
    }];
  }

  goToCampaign(campaign: any): void {
    this.router.navigate(['/crm/leads/campaigns', campaign.id]);
  }

  goBack(): void {
    this.router.navigate(['/crm/leads/campaigns', this.campaignId]);
  }

  showHover(event: MouseEvent, campaign: any): void {
    this.hoveredCampaign = campaign;
    this.hoverPosition   = { x: event.clientX + 10, y: event.clientY + 10 };
  }

  hideHover(): void {
    this.hoveredCampaign = null;
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'Planned':     return 'badge-early';
      case 'In Progress': return 'badge-mid';
      case 'Completed':   return 'badge-won';
      case 'Aborted':     return 'badge-lost';
      default:            return '';
    }
  }
}