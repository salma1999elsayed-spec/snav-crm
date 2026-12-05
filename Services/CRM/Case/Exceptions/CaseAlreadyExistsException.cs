// CRM/Case/Exceptions/CaseAlreadyExistsException.cs
namespace CRM.Case.Exceptions
{
    public class CaseAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public CaseAlreadyExistsException() : base("Case Id already exists!") { }
    }
}