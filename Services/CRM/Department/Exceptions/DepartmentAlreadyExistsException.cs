

using BuildingBlocks.Exceptions;

namespace CRM.Department.Exceptions
{
    public class DepartmentAlreadyExistsException : ServiceDomainException
    {
        public DepartmentAlreadyExistsException() : base(" Department Record Already Exists!") { }
        public DepartmentAlreadyExistsException(string message) : base(message) { }
        public DepartmentAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

    }
}



    