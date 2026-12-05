// CRM/Invoice/EfConfig/EfConfigInvoice.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Invoice.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigInvoice : DomainEfConfigBase<CRM.Models.Invoice>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Invoice> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.InvoiceNumber).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Currency).HasMaxLength(10);
            entity.Property(x => x.TotalAmount).HasColumnType("decimal(18,2)");
            entity.Property(x => x.Notes).HasMaxLength(1000);

            // Numbers are sequential per tenant; CRM invoices an order once (the ERP may invoice it in parts).
            entity.HasIndex("TenantId", nameof(CRM.Models.Invoice.InvoiceNumber)).IsUnique();
            entity.HasIndex(x => x.OrderId).IsUnique().HasFilter("[OrderId] IS NOT NULL AND [FromErp] = 0");
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.Property(x => x.ErpStatus).HasMaxLength(50);
            entity.Property(x => x.ErpPaidAmount).HasColumnType("decimal(18,2)");
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");

            // An invoice is a financial record: the order and account behind it cannot be deleted from under it.
            entity.HasOne(x => x.Order).WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Restrict);
            entity.HasMany(x => x.LineItems).WithOne(x => x.Invoice).HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Payments).WithOne(x => x.Invoice).HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        }
    }

    public class EfConfigInvoiceLineItem : DomainEfConfigBase<CRM.Models.InvoiceLineItem>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.InvoiceLineItem> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.ProductName).IsRequired().HasMaxLength(200);
            entity.Property(x => x.ProductCode).HasMaxLength(50);
            entity.Property(x => x.Quantity).HasColumnType("decimal(18,2)");
            entity.Property(x => x.UnitPrice).HasColumnType("decimal(18,2)");
            entity.Property(x => x.Discount).HasColumnType("decimal(5,2)");
            entity.Property(x => x.TotalPrice).HasColumnType("decimal(18,2)");
        }
    }
}
