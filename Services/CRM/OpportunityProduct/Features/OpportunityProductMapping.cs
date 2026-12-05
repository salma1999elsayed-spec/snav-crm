using Mapster;
using CRM.OpportunityProduct.Features.CreatingOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingByIdOpportunityProduct.V1;
namespace CRM.OpportunityProduct.Features;
using CRM.Models;
public class OpportunityProductMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<OpportunityProduct, OpportunityProductResult>().MapToConstructor(true);
        config.NewConfig<OpportunityProduct, OpportunityProductCreatedDomainEvent>().MapToConstructor(true);
    }
}