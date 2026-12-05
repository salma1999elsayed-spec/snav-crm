import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MenuItem, MessageService } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { PermissionService } from '../../permission/permission.service';
import { Contract, ContractDisplayStatus, ContractStatus } from '../contract.models';
import { ContractService, allowedContractTransitions, contractError, contractReadError, isContractEditable, isExpiringSoon } from '../contract.service';
import { ContractAccess, NO_CONTRACT_ACCESS, loadContractAccess, ownsContract } from '../contract-access';
import { ContractFormDialogComponent } from '../contract-form/contract-form-dialog.component';
import { transitionLabel } from '../contract-list/contract-list.component';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

/**
 * A contract's own page (/crm/leads/contracts/:id): its terms, status and history, and what can be
 * done with it next. Opened from the Contracts list and from an account's Contracts list.
 */
@Component({
  selector: 'app-contract-detail',
  standalone: true,
  imports: [CrmDatePipe, CrmDescriptionComponent, CommonModule, RouterModule, ButtonModule, MenuModule, ToastModule, ContractFormDialogComponent],
  providers: [MessageService],
  templateUrl: './contract-detail.component.html',
  styleUrls: ['../../quotes/quote-shared.scss', '../contract-list/contract-list.component.scss', './contract-detail.component.scss'],
})
export class ContractDetailComponent implements OnInit, OnDestroy {
  @ViewChild(ContractFormDialogComponent) contractForm?: ContractFormDialogComponent;

  contractId = '';
  contract: Contract | null = null;
  /** True once the server has answered and has no contract with this id. */
  notFound = false;
  access: ContractAccess = NO_CONTRACT_ACCESS;
  /** The contract is being read from the server, and why it could not be ('' when it was). */
  loading = false;
  loadError = '';
  busy = false;

  private sub?: Subscription;
  private loadSub?: Subscription;
  private nameSub?: Subscription;

  /** Delete is the owner's or an administrator's (ownsContract). */
  private readonly activityAccess = inject(ActivityAccessService);

  constructor(
    private contractService: ContractService,
    private permissions: PermissionService,
    private route: ActivatedRoute,
    private router: Router,
    private messageService: MessageService,
  ) { }

  ngOnInit(): void {
    loadContractAccess(this.permissions).then(access => this.access = access);
    this.sub = this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      if (id !== this.contractId) { this.contract = null; }
      this.contractId = id;
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.loadSub?.unsubscribe();
    this.nameSub?.unsubscribe();
  }

  /** Reads the contract from the server. A failure says why and offers Try again; the page never shows an older copy. */
  load(): void {
    this.loadSub?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.notFound = false;
    this.loadSub = this.contractService.getById(this.contractId).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: contract => {
        this.show(contract);
        this.notFound = !contract;
      },
      error: err => {
        this.show(null);
        this.loadError = contractReadError(err);
      },
    });
  }

  /** The contract as the server holds it. A contract row names its deal by id only, so the name is read on its own. */
  private show(contract: Contract | null): void {
    this.nameSub?.unsubscribe();
    const known = contract?.opportunityId && contract.opportunityId === this.contract?.opportunityId ? this.contract.opportunityName : '';
    this.contract = contract && { ...contract, opportunityName: known };
    if (!contract?.opportunityId || known) { return; }
    this.nameSub = this.contractService.opportunityName(contract.opportunityId).subscribe({
      next: opportunityName => { if (this.contract) { this.contract = { ...this.contract, opportunityName }; } },
      // Without its name the link still opens the deal.
      error: () => { },
    });
  }

  get canEdit(): boolean { return !!this.contract && this.access.canUpdate && isContractEditable(this.contract.status); }
  /**
   * The header's ▾, as on every record page. A contract's status moves by its step buttons (Submit for Approval,
   * Activate...), which stay in the header with Edit; its owner is not changed here. So the ▾ holds Delete.
   */
  get moreActions(): MenuItem[] {
    return crmRowMenu({
      records: 'contracts',
      delete: { run: () => this.remove(), allowed: this.canDelete && !this.busy,
        hint: this.access.canDelete ? 'Only a Draft contract can be deleted, by its owner or an administrator.' : undefined },
    });
  }

  get canDelete(): boolean { return !!this.contract && this.access.canDelete && this.contract.status === 'Draft' && ownsContract(this.contract, this.activityAccess); }
  get nextStatuses(): ContractStatus[] {
    return this.contract && this.access.canUpdate ? allowedContractTransitions(this.contract.status) : [];
  }
  get expiringSoon(): boolean { return !!this.contract && isExpiringSoon(this.contract); }
  /** The history, newest first. */
  get history() { return this.contract ? [...this.contract.history].reverse() : []; }

  statusClass(status: ContractDisplayStatus): string {
    return 'ct-status-' + status.toLowerCase().replace(/\s+/g, '-');
  }

  transitionLabel(to: ContractStatus): string { return transitionLabel(to); }

  edit(): void {
    if (this.canEdit && this.contract) { this.contractForm?.openEdit(this.contract); }
  }

  /** The page shows the contract as the server answered the save. */
  onSaved(event: { contract: Contract }): void {
    this.show(event.contract);
    this.messageService.add({ severity: 'success', summary: 'Saved', detail: `Contract ${event.contract.contractNumber} updated.` });
  }

  /** Moved on the server; the page then shows the server's answer, with the buttons for its new status. */
  changeStatus(to: ContractStatus): void {
    const c = this.contract;
    if (!c || !this.access.canUpdate || this.busy) { return; }
    this.busy = true;
    this.contractService.changeStatus(c.id, to).subscribe({
      next: saved => {
        this.busy = false;
        this.show(saved);
        this.messageService.add({ severity: 'success', summary: saved.status, detail: `Contract ${saved.contractNumber} is now ${saved.status}.` });
      },
      error: err => {
        this.busy = false;
        this.messageService.add({ severity: 'warn', summary: 'Not changed', detail: contractError(err, 'The status was not changed.'), life: 6000 });
        // Refused, perhaps because the contract moved on elsewhere: the page shows what the server holds.
        this.load();
      },
    });
  }

  remove(): void {
    const c = this.contract;
    if (!c || !this.canDelete || this.busy) { return; }
    this.busy = true;
    this.contractService.delete(c.id).subscribe({
      next: () => {
        this.busy = false;
        // Back to the contracts it was listed with: its account's, when it had one.
        this.router.navigate(['/crm/leads/contracts'], { queryParams: c.accountId ? { account: c.accountId } : {} });
      },
      error: err => {
        this.busy = false;
        this.messageService.add({ severity: 'warn', summary: 'Not deleted', detail: contractError(err, 'The contract was not deleted.'), life: 6000 });
        this.load();
      },
    });
  }
}
