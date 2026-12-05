using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Note.Features.GettingPageNote.V1;

/// <summary>One page of the notes of a record, newest first.</summary>
public record GetPageNotes(CommonGetPageReqDto Request) : IQuery<GetPageNotesResult>;
public record GetPageNotesResult(System.Collections.Generic.List<NoteResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageNotesHandler : IQueryHandler<GetPageNotes, GetPageNotesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageNotesHandler> _logger;

    public GetPageNotesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageNotesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageNotesResult> Handle(GetPageNotes request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        // Without the record whose rows to list, every row in the tenant would come back.
        if (!req.Filters.ContainsKey("LeadId") && !req.Filters.ContainsKey("ContactId") && !req.Filters.ContainsKey("AccountId") && !req.Filters.ContainsKey("OpportunityId") && !req.Filters.ContainsKey("CampaignId") && !req.Filters.ContainsKey("CaseId"))
            return new GetPageNotesResult(new(), ListPaging.PageInfo(1, ListPaging.Resolve(_settings, req).PageSize, 0));
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.Note>().AsNoTracking()
            .Where(x => search == null || x.Title.Contains(search) || (x.Body != null && x.Body.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Note, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Note, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageNotesResult(rows.Select(x => NoteResult.From(x)).ToList(), pageInfo);
    }
}
