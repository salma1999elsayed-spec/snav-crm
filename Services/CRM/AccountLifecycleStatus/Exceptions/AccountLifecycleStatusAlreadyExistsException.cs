namespace CRM.AccountLifecycleStatus.Exceptions
{
    public class AccountLifecycleStatusAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public AccountLifecycleStatusAlreadyExistsException() : base("AccountLifecycleStatus Id already exists!") { }
    }
}