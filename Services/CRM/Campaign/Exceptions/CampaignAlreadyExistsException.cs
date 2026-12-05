// CRM/Campaign/Exceptions/CampaignAlreadyExistsException.cs
namespace CRM.Campaign.Exceptions
{
    public class CampaignAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public CampaignAlreadyExistsException() : base("Campaign Id already exists!") { }
    }
}