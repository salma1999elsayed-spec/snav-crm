import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';

import { CrmRecordPickerComponent, PickedRecord } from '../../shared/record-picker/crm-record-picker.component';
import { toLocalDateString } from '../../shared/local-date.util';
import { Contract } from '../contract.models';
import { ContractService, contractEndDate, contractError, isContractEditable } from '../contract.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

interface ContractForm {
  accountId: string;
  startDate: string;
  termMonths: number | null;
  contractValue: number | null;
  renewalTerms: string;
  description: string;
}

/**
 * New Contract and Edit Contract, the same on the Contracts list and a contract's page. The
 * Account is searched and picked here, or comes filled in when the form is opened for one (from
 * an account's Contracts list). Opened from an account's page, the Account is fixed to it: a contract for another account is made from the Contracts page. An existing
 * contract's Account is fixed too (the server never moves a contract to another account).
 */
@Component({
  selector: 'crm-contract-form-dialog',
  standalone: true,
  imports: [CrmDatePipe, CrmRecordPickerComponent, CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, InputTextModule],
  templateUrl: './contract-form-dialog.component.html',
  styleUrls: ['../contract-list/contract-list.component.scss'],
})
export class ContractFormDialogComponent implements OnInit {
  /** The contract saved: created as a draft, or updated. */
  @Output() saved = new EventEmitter<{ contract: Contract; created: boolean }>();

  visible = false;
  editingId: string | null = null;
  form: ContractForm = this.emptyForm();
  formError = '';
  /** True while the server saves the contract. */
  saving = false;
  accountOptions: { label: string; value: string }[] = [];
  /** The Account cannot be changed: opened from an account's page, or editing a contract. */
  accountLocked = false;
  private pendingAccount = '';

  constructor(
    private contractService: ContractService,
  ) { }

  ngOnInit(): void { }

  /**
   * Opens an empty form; on an account's behalf when one is given. `lockAccount` (an account's
   * page) keeps that account: the field shows it and cannot be changed.
   */
  openNew(accountId = '', options: { lockAccount?: boolean; accountName?: string } = {}): void {
    this.editingId = null;
    this.form = { ...this.emptyForm(), accountId };
    this.pendingAccount = accountId;
    this.accountLocked = !!(options.lockAccount && accountId);
    if (this.accountLocked) { this.ensureAccountOption(accountId, options.accountName); }
    this.formError = '';
    this.visible = true;
  }

  /** Opens the contract's terms, while it is still a draft or in approval. */
  openEdit(c: Contract): void {
    if (!isContractEditable(c.status)) { return; }
    this.editingId = c.id;
    this.form = {
      accountId: c.accountId, startDate: c.startDate, termMonths: c.termMonths,
      contractValue: c.contractValue, renewalTerms: c.renewalTerms, description: c.description,
    };
    this.pendingAccount = '';
    this.accountLocked = true;
    // An account this list does not know yet still shows by name.
    this.ensureAccountOption(c.accountId, c.accountName);
    this.formError = '';
    this.visible = true;
  }

  /** The end date the form would save, for showing under the term. */
  get formEndDate(): string {
    const term = Number(this.form.termMonths);
    return this.form.startDate && Number.isInteger(term) && term > 0 ? contractEndDate(this.form.startDate, term) : '';
  }

  /** Saved on the server first: the dialog closes once the server has it, and says why when not. */
  save(): void {
    if (this.saving) { return; }
    // A fixed account is the one the form was opened for, whatever the field holds.
    if (this.accountLocked && !this.editingId && this.pendingAccount) { this.form.accountId = this.pendingAccount; }
    const input = {
      ...this.form,
      accountName: this.accountOptions.find(a => a.value === this.form.accountId)?.label || '',
    };
    const created = !this.editingId;
    this.saving = true;
    this.formError = '';
    (this.editingId ? this.contractService.update(this.editingId, input) : this.contractService.create(input)).subscribe({
      next: contract => {
        this.saving = false;
        this.visible = false;
        this.saved.emit({ contract, created });
      },
      error: err => {
        this.saving = false;
        this.formError = contractError(err, 'The contract was not saved.');
      },
    });
  }

  /** The account shows by name even before (or without) the accounts list coming in. */
  private ensureAccountOption(accountId: string, name?: string): void {
    if (!accountId || this.accountOptions.some(a => a.value === accountId)) { return; }
    this.accountOptions = [{ label: name || 'Account', value: accountId }, ...this.accountOptions];
  }

  private emptyForm(): ContractForm {
    return {
      accountId: '', startDate: toLocalDateString(new Date()), termMonths: 12,
      contractValue: null, renewalTerms: '', description: '',
    };
  }

  /** An account picked: its name goes with the save. */
  rememberAccount(record: PickedRecord | null): void {
    if (record?.id) { this.ensureAccountOption(record.id, record.text); }
  }
}
