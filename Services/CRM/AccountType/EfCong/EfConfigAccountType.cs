using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.AccountType.EfCong
{
    using CRM.Models;

    public class EfConfigAccountType : DomainEfConfigBase<AccountType>
	{
		public override void Configure(EntityTypeBuilder<AccountType> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);

		 
		}
	}
}
