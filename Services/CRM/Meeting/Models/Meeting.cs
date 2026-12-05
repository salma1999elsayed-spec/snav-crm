


using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Meeting.Models
{
    public record Meeting : Aggregate<Guid>
    {
        public string? Title { get; set; }
        public string? Description { get; set; }
        public Guid ContactId { get; set; }
        public DateTime From { get; set; }
        public DateTime To { get; set; }
        public string? MeetingUrl { get; set; }



        public Meeting(string? title, string? description, Guid contactId, DateTime from, DateTime to, string? meetingUrl)
        {
            Title = title;
            Description = description;
            ContactId = contactId;
            From = from;
            To = to;
            MeetingUrl = meetingUrl;
        }

        [ForeignKey("ContactId")]
        public virtual CRM.Models.Contact? Contact { get; set; }

    }
}




