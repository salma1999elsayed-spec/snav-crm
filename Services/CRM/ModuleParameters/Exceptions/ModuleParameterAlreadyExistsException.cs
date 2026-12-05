using BuildingBlocks.Exceptions;

namespace CRM.ModuleParameters.Exceptions
{
    public class ModuleParameterAlreadyExistsException : ServiceDomainException
    {
        public ModuleParameterAlreadyExistsException() : base("ModuleParameter Already Exists!")
        {        
        }

        public ModuleParameterAlreadyExistsException(string message) : base(message)
        {
        }

        public ModuleParameterAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}

