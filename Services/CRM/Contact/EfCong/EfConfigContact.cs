using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Contact.EfCong
{     using CRM.Models;
	public class EfConfigContact : DomainEfConfigBase<Contact>
	{
		public override void Configure(EntityTypeBuilder<Contact> entity)
		{
			base.Configure(entity);
			entity.HasIndex(x => x.OwnerId);
			entity.ToTable("Contact");
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
            entity.Navigation(e => e.Account).AutoInclude();
            entity.Navigation(e => e.LeadSource).AutoInclude();
            // Reports To: a contact of the same table. Not cascaded (a manager's delete clears the
            // link, see DeleteContact); SQL Server refuses a cascading self-reference anyway.
            entity.HasOne<Contact>().WithMany().HasForeignKey(x => x.ReportsToId).OnDelete(DeleteBehavior.NoAction);

            //builder.Ignore(f => f.TenantId);



        }
    }
}
