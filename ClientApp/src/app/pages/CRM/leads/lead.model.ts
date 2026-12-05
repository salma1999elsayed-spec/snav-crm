// Lead Data Models and DTOs

export interface AccountNested {
  id?: string | null;
  code?: string | null;
  description?: string | null;
  arabicDescription?: string | null;
}

export interface LookupNested {
  code?: string | null;
  description?: string | null;
  arabicDescription?: string | null;
}

export interface LeadResult {
  id?: string;
  code?: string | null;
  description?: string | null;
  arabicDescription?: string | null;
  amount?: number | null;
  expectedCloseDate?: any;
  note?: string | null;
  leadSourceId?: string | null;
  leadStateId?: string | null;
  currencyId?: string | null;
  accountId?: string | null;
  leadTypeId?: string | null;
  assignTo?: string | null;

  // Newly Added Fields
  leadStatus?: string | null;
  company?: string | null;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  street?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  zipPostalCode?: string | null;
  industry?: string | null;
  numberOfEmployees?: number | null;
  annualRevenue?: number | null;

  account?: AccountNested | null;
  leadSource?: LookupNested | null;
  leadState?: LookupNested | null;
  leadType?: LookupNested | null;
}

export interface leads extends LeadResult {
  currency?: string;
  status?: string;
  type?: string;
  leadSources?: string;
}

export interface CreateLeadDto {
  code?: string | null;
  description?: string | null;
  arabicDescription?: string | null;
  amount?: number | null;
  expectedCloseDate?: any;
  note?: string | null;
  leadSourceId?: string | null;
  currencyId?: string | null;
  accountId?: string | null;
  leadTypeId?: string | null;
  assignTo?: string | null;

  // Newly Added Fields
  leadStatus?: string | null;
  company?: string | null;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  street?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  zipPostalCode?: string | null;
  industry?: string | null;
  numberOfEmployees?: number | null;
  annualRevenue?: number | null;
}

export interface UpdateLeadDto {
  id: string;
  code?: string | null;
  description?: string | null;
  arabicDescription?: string | null;
  amount?: number | null;
  expectedCloseDate?: any;
  note?: string | null;
  leadSourceId?: string | null;
  currencyId?: string | null;
  accountId?: string | null;
  leadTypeId?: string | null;
  assignTo?: string | null;

  // Newly Added Fields
  leadStatus?: string | null;
  company?: string | null;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  street?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  zipPostalCode?: string | null;
  industry?: string | null;
  numberOfEmployees?: number | null;
  annualRevenue?: number | null;
}

export interface ChangeLeadStateDto {
  id: string;
  leadStateId: string;
}

export interface ConvLeadToOpportDto {
  id: string;
  addContact?: boolean;
  fullName?: string;
  eamil?: string;
  phone?: string;
  phoneExtension?: string;
  fax?: string;
  mobile?: string;
  position?: string;
}

export interface LeadPageInfo {
  pageSize: number;
  pageIndex: number;
  totalItems: number;
  totalPages: number;
}

export interface LeadPageResult {
  items: LeadResult[];
  pageInfo: LeadPageInfo;
}
