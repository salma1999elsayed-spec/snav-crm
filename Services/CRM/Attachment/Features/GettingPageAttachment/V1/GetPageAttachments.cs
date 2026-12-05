using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Attachment.Features.GettingPageAttachment.V1;

/// <summary>One page of the files of a record, newest first. The file bytes are left out: they are downloaded one at a time.</summary>
public record GetPageAttachments(CommonGetPageReqDto Request) : IQuery<GetPageAttachmentsResult>;
public record GetPageAttachmentsResult(System.Collections.Generic.List<AttachmentResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageAttachmentsHandler : IQueryHandler<GetPageAttachments, GetPageAttachmentsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageAttachmentsHandler> _logger;

    public GetPageAttachmentsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageAttachmentsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageAttachmentsResult> Handle(GetPageAttachments request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        // Without the record whose rows to list, every row in the tenant would come back.
        if (!req.Filters.ContainsKey("LeadId") && !req.Filters.ContainsKey("ContactId") && !req.Filters.ContainsKey("AccountId") && !req.Filters.ContainsKey("OpportunityId") && !req.Filters.ContainsKey("ActivityId") && !req.Filters.ContainsKey("CampaignId") && !req.Filters.ContainsKey("CaseId"))
            return new GetPageAttachmentsResult(new(), ListPaging.PageInfo(1, ListPaging.Resolve(_settings, req).PageSize, 0));
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.Attachment>().AsNoTracking()
            .Where(x => search == null || x.FileName.Contains(search) || (x.Description != null && x.Description.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Attachment, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Attachment, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.Select(CRM.Attachment.AttachmentProjection.WithoutContent).ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageAttachmentsResult(rows, pageInfo);
    }
}
