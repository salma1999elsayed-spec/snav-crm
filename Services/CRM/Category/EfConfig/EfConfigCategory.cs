using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Category.EfConfig
{
    using CRM.Models;
    public class EfConfigCategory : DomainEfConfigBase<CRM.Models.Category>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Category> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(150);

            // A catalog or a parent with categories under it cannot be deleted out from under
            // them; the handlers say so before the database has to.
            entity.HasOne(x => x.Catalog).WithMany(x => x.Categories)
                .HasForeignKey(x => x.CatalogId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(x => x.ParentCategory).WithMany(x => x.SubCategories)
                .HasForeignKey(x => x.ParentCategoryId).OnDelete(DeleteBehavior.Restrict);

            entity.HasIndex(x => new { x.CatalogId, x.ParentCategoryId, x.Name });
        }
    }
}
