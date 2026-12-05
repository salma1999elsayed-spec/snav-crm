namespace CRM.PriceBook.Exceptions
{
    public class PriceBookAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public PriceBookAlreadyExistsException() : base("PriceBook Id already exists!") { }
    }
}