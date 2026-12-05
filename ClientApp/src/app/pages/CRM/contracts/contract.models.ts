/**
 * Contracts: the agreement an account signs, for a term, that orders can then be placed under.
 *
 * The CRM server's CRMContracts, read and written by ContractService; nothing of them is kept on
 * the device. The server keeps the dates, status, value, renewal terms and description; the term
 * in months is worked out from the dates.
 */

/** The statuses a contract is stored in. "Expired" is never stored: it is an Activated contract past its end date. */
export const CONTRACT_STATUSES = ['Draft', 'In Approval Process', 'Activated', 'Terminated'] as const;
export type ContractStatus = typeof CONTRACT_STATUSES[number];

/** What a contract shows as, which adds Expired to the stored statuses. */
export type ContractDisplayStatus = ContractStatus | 'Expired';

export interface ContractHistoryEntry {
  date: string;
  action: string;
  detail?: string;
}

export interface ContractRecord {
  id: string;
  contractNumber: string;
  accountId: string;
  accountName: string;
  opportunityId: string;
  opportunityName: string;
  status: ContractStatus;
  /** yyyy-mm-dd */
  startDate: string;
  termMonths: number;
  /** yyyy-mm-dd; always the start plus the term, less a day. */
  endDate: string;
  contractValue: number | null;
  renewalTerms: string;
  description: string;
  owner: string;
  /** The owner's user id: the user who created the contract (contracts have no Change Owner). */
  ownerId?: string;
  activatedDate: string | null;
  history: ContractHistoryEntry[];
  createdDate: string;
  lastModifiedDate: string;
}

export interface Contract extends ContractRecord {
  displayStatus: ContractDisplayStatus;
  /** Days until the end date; negative once it has passed. */
  daysToEnd: number;
}

export interface ContractInput {
  accountId: string;
  accountName: string;
  opportunityId?: string;
  opportunityName?: string;
  startDate: string;
  termMonths: number | string | null;
  contractValue?: number | string | null;
  renewalTerms?: string;
  description?: string;
}
