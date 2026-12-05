namespace CRM.Label.Exceptions
{
    public class LabelAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public LabelAlreadyExistsException() : base("Label Id already exists!") { }
    }
}