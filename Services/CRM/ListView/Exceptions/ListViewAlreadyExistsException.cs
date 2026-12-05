namespace CRM.ListView.Exceptions
{
    public class ListViewAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public ListViewAlreadyExistsException() : base("ListView Id already exists!") { }
    }
}