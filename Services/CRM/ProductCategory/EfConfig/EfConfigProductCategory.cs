using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.ProductCategory.EfConfig
{
    using CRM.Models;
    public class EfConfigProductCategory : DomainEfConfigBase<CRM.Models.ProductCategory>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.ProductCategory> entity)
        {
            base.Configure(entity);
            // Only the link goes when either side is deleted.
            entity.HasOne(x => x.Product).WithMany()
                .HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.Category).WithMany(x => x.ProductCategories)
                .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.ProductId, x.CategoryId }).IsUnique();
        }
    }
}
