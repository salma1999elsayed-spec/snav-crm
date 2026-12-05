// CRM/EmailMessage/Features/GettingAllEmailMessage/V1/GetAllEmailMessage.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.EmailMessage.Features.GettingAllEmailMessage.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllEmailMessage(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId)
    : IQuery<System.Collections.Generic.List<EmailMessageResult>>;

public class GetAllEmailMessageHandler : IQueryHandler<GetAllEmailMessage, System.Collections.Generic.List<EmailMessageResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllEmailMessageHandler> _logger;
    public GetAllEmailMessageHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllEmailMessageHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<EmailMessageResult>> Handle(GetAllEmailMessage request, CancellationToken cancellationToken)
    {
        // The record's emails, with those of the leads converted into it (RecordActivityFilter).
        var links = new global::CRM.Task.RecordActivityLinks(request.LeadId, request.ContactId, request.AccountId, request.OpportunityId, null);
        var query = global::CRM.Task.RecordActivityFilter.Apply(_context.Set<CRM.Models.EmailMessage>().AsNoTracking(), _context, links);

        var entries = await query.OrderByDescending(x => x.SentDateTime).ToListAsync(cancellationToken);
        await global::CRM.Task.RecordActivityFilter.FillFromConvertedLeadsAsync(_context, entries, e => e.LeadId, (e, lead) =>
        {
            e.ContactId ??= lead.ContactId;
            e.AccountId ??= lead.AccountId;
            e.OpportunityId ??= lead.OpportunityId;
        }, cancellationToken);
        global::CRM.Task.RecordActivityFilter.NameRecord(entries, links, e => (e.LeadId, e.ContactId, e.AccountId, e.OpportunityId),
            (e, l) => { (e.LeadId, e.ContactId, e.AccountId, e.OpportunityId) = l; });
        return _mapper.Map<System.Collections.Generic.List<EmailMessageResult>>(entries);
    }
}