using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Sector.EfCong
{     using CRM.Models;
	public class EfConfigSector : DomainEfConfigBase<Sector>
	{
		public override void Configure(EntityTypeBuilder<Sector> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);     
			      entity.ToTable("Sector");

  
		}
	}
}
