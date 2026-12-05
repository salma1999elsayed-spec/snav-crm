namespace CRM.Industry.Exceptions
{
    public class IndustryAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public IndustryAlreadyExistsException() : base("Industry Id already exists!") { }
    }
}