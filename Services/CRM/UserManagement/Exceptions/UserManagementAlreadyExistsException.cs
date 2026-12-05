

using BuildingBlocks.Exceptions;

namespace CRM.UserManagement.Exceptions
{
    public class UserManagementAlreadyExistsException : ServiceDomainException
    {
        public UserManagementAlreadyExistsException() : base(" UserManagement Record Already Exists!") { }
        public UserManagementAlreadyExistsException(string message) : base(message) { }
        public UserManagementAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

    }
}



    