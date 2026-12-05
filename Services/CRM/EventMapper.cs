using BuildingBlocks.Core.Event;
using CRM.Messaging;


namespace CRM
{
    public class EventMapper : IEventMapper
    {
        public IIntegrationEvent? MapToIntegrationEvent(IDomainEvent @event)
        {
            return @event switch
            {
                RequestForSendMailCreatedDomainEvent e => new RequestForSendMailCreatedIntegrationEvent(e.ConfigId, e.ToName, e.ToAddress, e.CcRecipients, e.BccRecipients, e.TempletId, e.Subject, e.Content, e.dynamicData, e.Attachments),
                RequestForNotificationCreatedDomainEvent e => new RequestForNotificationCreatedIntegrationEvent(e.GroupId, e.Title, e.Details, e.CustomFields) { Actions = e.Actions, CategoryId = e.CategoryId, Priority = e.Priority, NotificationArea = e.NotificationArea, IsSeen = e.IsSeen },
                _ => null
            };
        }

        public IInternalCommand? MapToInternalCommand(IDomainEvent @event)
        {
            return @event switch
            {
                _ => null
            };
        }

        // No external events are consumed any more (the ERP and HR consumers were removed).
        public IInternalCommand? MapToInternalCommand(IIntegrationEvent @event) => null;
    }
}
