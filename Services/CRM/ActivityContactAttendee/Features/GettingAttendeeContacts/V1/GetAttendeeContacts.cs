using BuildingBlocks.Core.CQRS;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.ActivityContactAttendee.Features.GettingAttendeeContacts.V1
{
    /// <summary>
    /// Who the invited contacts are, so an attendee list shows names without a call per contact
    /// (the lead attendees carry the lead's name the same way).
    /// </summary>
    public record GetAttendeeContacts(IReadOnlyCollection<Guid> ContactIds) : IQuery<Dictionary<Guid, AttendeeContact>>;
    public record AttendeeContact(string? FullName, string? Email, string? Title);

    public class GetAttendeeContactsHandler : IQueryHandler<GetAttendeeContacts, Dictionary<Guid, AttendeeContact>>
    {
        private readonly ApplicationDbContext _context;
        public GetAttendeeContactsHandler(ApplicationDbContext context)
        {
            _context = context;
        }

        public async System.Threading.Tasks.Task<Dictionary<Guid, AttendeeContact>> Handle(GetAttendeeContacts request, CancellationToken cancellationToken)
        {
            var ids = request.ContactIds.Distinct().ToList();
            if (ids.Count == 0)
                return new Dictionary<Guid, AttendeeContact>();
            var rows = await _context.Set<CRM.Models.Contact>()
                .Where(c => ids.Contains(c.Id))
                .Select(c => new { c.Id, c.FullName, c.FirstName, c.LastName, c.Email, c.Title })
                .ToListAsync(cancellationToken);
            return rows.ToDictionary(c => c.Id, c => new AttendeeContact(
                string.IsNullOrWhiteSpace(c.FullName) ? $"{c.FirstName} {c.LastName}".Trim() : c.FullName,
                c.Email, c.Title));
        }
    }
}
