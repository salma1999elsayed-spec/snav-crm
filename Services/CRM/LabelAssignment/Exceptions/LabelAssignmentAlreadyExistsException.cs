namespace CRM.LabelAssignment.Exceptions
{
    public class LabelAssignmentAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public LabelAssignmentAlreadyExistsException() : base("This record already has this Label assigned!") { }
    }
}