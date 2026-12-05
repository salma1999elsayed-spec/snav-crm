namespace CRM
{
    public interface ISettings
    {
        public int MinPageSize { get; set; } 
        public int MaxPageSize { get; set; }
        public int DefaultPageSize { get; set; } 
        public int PurchaseRequisitionNoLength { get; set; } 
        public int PurchaseInquiryNoLength { get; set; } 
        public int PurchaseOrderNoLength { get; set; } 
        public string PurchaseRequisitionSeries { get; set; } 
        public string PurchaseInquirySeries { get; set; }
        public string PurchaseOrderSeries { get; set; }
        public string PurchaseSupplierCreditSeries { get; set; }
        public bool UpdateSupplierLastPriceItems { get; set; }
    }
    public class Settings:ISettings
    {
        public static Settings Instance = new();
        public  int MinPageSize { get; set; } = 5;
        /// <summary>
        /// The largest page a caller may ask for. Was 250, which the CRM web client sat above:
        /// its list screens load their records in one request and then search, filter and page
        /// that array in the browser, so they ask for the lot. 1000 records per tenant is the
        /// size those screens are being taken to, and 2000 leaves room above it.
        ///
        /// A page this size is roughly a megabyte on the wire for Leads, against gRPC's 4MB
        /// default receive limit. An entity with more text per row than a lead could approach
        /// that, so it is worth watching rather than assuming.
        /// </summary>
        public  int MaxPageSize { get; set; } = 2000;
        public  int DefaultPageSize { get; set; } = 10;
        public  int PurchaseRequisitionNoLength { get; set; } = 8;
        public  int PurchaseInquiryNoLength { get; set; } = 3;
        public  int PurchaseOrderNoLength { get; set; } = 8;
        public string PurchaseRequisitionSeries { get; set; } = "PR-";
        public string PurchaseInquirySeries { get; set; } = "PI-";
        public string PurchaseOrderSeries { get; set; } = "PO-";
        public string PurchaseSupplierCreditSeries { get; set; } = "PSC-";
        public bool UpdateSupplierLastPriceItems { get; set; } = false;

        public Settings()
        {
            
        }
    }
}
