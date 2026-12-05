using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Payment.Features.GettingPagePayment.V1;

/// <summary>One page of payments (of an invoice), oldest first unless sorted otherwise.</summary>
public record GetPagePayments(CommonGetPageReqDto Request) : IQuery<GetPagePaymentsResult>;
public record GetPagePaymentsResult(System.Collections.Generic.List<PaymentResult> Items, CommonPageInfoResDto PageInfo);

public class GetPagePaymentsHandler : IQueryHandler<GetPagePayments, GetPagePaymentsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPagePaymentsHandler> _logger;

    public GetPagePaymentsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPagePaymentsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPagePaymentsResult> Handle(GetPagePayments request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.Payment>().AsNoTracking()
            .Where(x => search == null || x.Method.Contains(search) || (x.Reference != null && x.Reference.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Payment, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Payment, Guid>(req.Orders, _logger) : query.OrderBy(x => x.PaymentDate);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPagePaymentsResult(rows.Select(x => PaymentResult.From(x)).ToList(), pageInfo);
    }
}
