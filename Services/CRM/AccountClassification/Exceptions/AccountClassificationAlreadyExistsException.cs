namespace CRM.AccountClassification.Exceptions
{
    public class AccountClassificationAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public AccountClassificationAlreadyExistsException() : base("AccountClassification Id already exists!") { }
    }
}