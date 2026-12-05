using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.EmailMessage.Features.GettingPageEmailMessage.V1;

/// <summary>
/// One page of the emails of a record (LeadId, ContactId, AccountId or OpportunityId filter), newest sent first. As
/// GetAllEmailMessage: a contact, account or opportunity also shows the emails of the leads converted into it.
/// </summary>
public record GetPageEmailMessages(CommonGetPageReqDto Request) : IQuery<GetPageEmailMessagesResult>;
public record GetPageEmailMessagesResult(System.Collections.Generic.List<EmailMessageResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageEmailMessagesHandler : IQueryHandler<GetPageEmailMessages, GetPageEmailMessagesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageEmailMessagesHandler> _logger;

    public GetPageEmailMessagesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageEmailMessagesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageEmailMessagesResult> Handle(GetPageEmailMessages request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var links = global::CRM.Task.RecordActivityFilter.Read(req.Filters);
        // Without the record whose emails to list, every email in the tenant would come back.
        if (links is { LeadId: null, ContactId: null, AccountId: null, OpportunityId: null })
            return new GetPageEmailMessagesResult(new(), ListPaging.PageInfo(1, ListPaging.Resolve(_settings, req).PageSize, 0));

        var search = PagedQuery.Search(req);
        var query = global::CRM.Task.RecordActivityFilter.Apply(_context.Set<CRM.Models.EmailMessage>().AsNoTracking(), _context, links)
            .Where(x => search == null || x.Subject.Contains(search) || (x.ToAddress != null && x.ToAddress.Contains(search)) || (x.FromAddress != null && x.FromAddress.Contains(search)))
            .ApplyCrmFilters<CRM.Models.EmailMessage, Guid>(global::CRM.Task.RecordActivityFilter.WithoutRecordKeys(req.Filters), _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.EmailMessage, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.SentDateTime);

        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        await global::CRM.Task.RecordActivityFilter.FillFromConvertedLeadsAsync(_context, rows, e => e.LeadId, (e, lead) =>
        {
            e.ContactId ??= lead.ContactId;
            e.AccountId ??= lead.AccountId;
            e.OpportunityId ??= lead.OpportunityId;
        }, cancellationToken);
        global::CRM.Task.RecordActivityFilter.NameRecord(rows, links, e => (e.LeadId, e.ContactId, e.AccountId, e.OpportunityId),
            (e, l) => { (e.LeadId, e.ContactId, e.AccountId, e.OpportunityId) = l; });
        return new GetPageEmailMessagesResult(_mapper.Map<System.Collections.Generic.List<EmailMessageResult>>(rows), pageInfo);
    }
}
