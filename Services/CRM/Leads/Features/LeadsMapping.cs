using Mapster;

using CRM.Leads.Features.CreatingLead.V1;

namespace CRM.WeatheLeadsrForecasts.Features;

using App.Grpc.Protobuf.CRM.Lead.v1.DTO;
using CRM.Account.Features;
using CRM.Leads.Features;
using CRM.Leads.Features.GettingAllByIdLead.V1;
using CRM.Models;
public class LeadsMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<CreateLead, Lead>()
            .Map(dest => dest.Code, src => src.Code)
            .Map(dest => dest.Description, src => src.Description)
            .Map(dest => dest.ArabicDescription, src => src.ArabicDescription)
            .Map(dest => dest.Amount, src => src.Amount)
            .Map(dest => dest.ExpectedCloseDate, src => src.ExpectedCloseDate)
            .Map(dest => dest.Note, src => src.Note)
            .Map(dest => dest.LeadSourceId, src => src.LeadSourceId)
            .Map(dest => dest.LeadStateId, src => src.LeadStateId)
            .Map(dest => dest.CurrencyId, src => src.CurrencyId)
            .Map(dest => dest.AccountId, src => src.AccountId)
            .Map(dest => dest.LeadTypeId, src => src.LeadTypeId)
            .Map(dest => dest.AssignTo, src => src.AssignTo)
            .Map(dest => dest.Company, src => src.Company)
            .Map(dest => dest.Title, src => src.Title)
            .Map(dest => dest.FirstName, src => src.FirstName)
            .Map(dest => dest.LastName, src => src.LastName)
            .Map(dest => dest.Website, src => src.Website)
            .Map(dest => dest.Phone, src => src.Phone)
            .Map(dest => dest.Email, src => src.Email)
            .Map(dest => dest.Street, src => src.Street)
            .Map(dest => dest.City, src => src.City)
            .Map(dest => dest.StateProvince, src => src.StateProvince)
            .Map(dest => dest.ZipPostalCode, src => src.ZipPostalCode)
            .Map(dest => dest.Industry, src => src.Industry)
            .Map(dest => dest.NumberOfEmployees, src => src.NumberOfEmployees)
            .Map(dest => dest.AnnualRevenue, src => src.AnnualRevenue)
            .IgnoreNonMapped(true)
            .MapToConstructor(true);


        config.NewConfig<Lead, LeadCreatedDomainEvent>();
        config.NewConfig<Lead, LeadResult>()
            .Map(dest => dest.Id, src => src.Id.ToString())
            .Map(dest => dest.Company, src => src.Company)
            .Map(dest => dest.Title, src => src.Title)
            .Map(dest => dest.FirstName, src => src.FirstName)
            .Map(dest => dest.LastName, src => src.LastName)
            .Map(dest => dest.Website, src => src.Website)
            .Map(dest => dest.Phone, src => src.Phone)
            .Map(dest => dest.Email, src => src.Email)
            .Map(dest => dest.Street, src => src.Street)
            .Map(dest => dest.City, src => src.City)
            .Map(dest => dest.StateProvince, src => src.StateProvince)
            .Map(dest => dest.ZipPostalCode, src => src.ZipPostalCode)
            .Map(dest => dest.Industry, src => src.Industry)
            .Map(dest => dest.NumberOfEmployees, src => src.NumberOfEmployees)
            .Map(dest => dest.AnnualRevenue, src => src.AnnualRevenue);
        config.NewConfig<LeadResult, LeadResponse>()
            .Map(dest => dest.Account, src => src.Account.Description)
            .Map(dest => dest.LeadSource, src => src.LeadSource.Description)
            .Map(dest => dest.LeadState, src => src.LeadState.Description)
            .Map(dest => dest.LeadType, src => src.LeadType.Description)
            // DateTime does not convert to a protobuf Timestamp on its own; without this the
            // field stays unset and the list is back to having no age to show. Same conversion
            // OpportunityMapping already does for its CreatedAt.
            .Map(dest => dest.CreatedAt,
                src => src.CreatedAt.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(src.CreatedAt.Value.ToUniversalTime())
                    : null)
            .MapToConstructor(true);


    }
    /*    public void Register(TypeAdapterConfig config)
        {
            config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

            config.NewConfig<CreateLead, Lead>().MapToConstructor(true);
            config.NewConfig<Lead, LeadCreatedDomainEvent>().MapToConstructor(true);

            config.NewConfig<Lead, LeadResult>()
                .MapToConstructor(true)
                .ConstructUsing(src => new LeadResult(
                    src.Id.ToString(),  // Assuming Id is a Guid, convert it to a string
                    src.Code,
                    src.Description,
                    src.ArabicDescription,
                    src.Amount,
                    src.ExpectedCloseDate,
                    src.Note,
                    src.LeadSourceId.ToString(),  // Assuming LeadSourceId is a Guid, convert it to a string
                    src.LeadStateId.ToString(),   // Assuming LeadStateId is a Guid, convert it to a string
                    src.CurrencyId,
                    src.AccountId.ToString(),      // Assuming AccountId is a Guid, convert it to a string
                    src.LeadTypeId.ToString(),     // Assuming LeadTypeId is a Guid, convert it to a string
                    src.AssignTo,

                    src.Account.Adapt<Account>(),
                    src.LeadSource.Adapt<LeadSource>(),
                     src.LeadState.Adapt<LeadState>(),
                    src.LeadType.Adapt<LeadType>()


                ));
        }
    */



}