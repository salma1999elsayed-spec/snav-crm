
    using CRM.CRMConfig;
    using System;

    namespace CRM.OpportunityState.Features
    {
        public record OpportunityStateResult : HasDocCode<Models.OpportunityState>
        {
            public string? Id { get; init; }
            public string? Name { get; set; }
        }
    }


    