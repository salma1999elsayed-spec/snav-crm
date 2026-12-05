namespace CRM.Product.Exceptions
{
    public class ProductAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public ProductAlreadyExistsException() : base("Product Id already exists!") { }
    }
    public class ProductCodeAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public ProductCodeAlreadyExistsException(string code) : base($"Product Code ({code}) already exists!") { }
    }
}