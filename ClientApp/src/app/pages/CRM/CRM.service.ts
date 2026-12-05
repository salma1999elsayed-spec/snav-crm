/** A catalogue product as the screens show it (ProductCatalogApiService reads and writes it). */
export interface CrmProduct {
  id: string;
  name: string;
  code: string;
  sku: string;
  description: string;
  family: string;
  active: boolean;
  unitPrice?: number;
  createdBy?: string;
  lastModifiedBy?: string;
  lastModifiedDate?: Date;
}
