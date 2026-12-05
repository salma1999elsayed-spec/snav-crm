namespace CRM.CampaignMember.Exceptions
{
    public class CampaignMemberAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public CampaignMemberAlreadyExistsException() : base("This record is already a member of this Campaign!") { }
    }
}