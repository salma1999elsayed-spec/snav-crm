

using BuildingBlocks.Exceptions;

namespace CRM.Dashboard.Exceptions
{
    public class DashboardAlreadyExistsException : ServiceDomainException
    {
        public DashboardAlreadyExistsException() : base(" Dashboard Record Already Exists!") { }
        public DashboardAlreadyExistsException(string message) : base(message) { }
        public DashboardAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

    }
}



    