

    using BuildingBlocks.Exceptions;

    namespace CRM.OpportunityState.Exceptions
    {
        public class OpportunityStateAlreadyExistsException : ServiceDomainException
        {
            public OpportunityStateAlreadyExistsException() : base(" OpportunityState Record Already Exists!") { }
            public OpportunityStateAlreadyExistsException(string message) : base(message) { }
            public OpportunityStateAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

        }
    }



    