namespace CRM.PricebookEntry.Exceptions
{
    public class PricebookEntryAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public PricebookEntryAlreadyExistsException() : base("This Product already exists in this Price Book!") { }
    }
}