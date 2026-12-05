using CRM.Shared;
// CRM/Currency/Features/GettingPageCurrency/V1/GetPageCurrency.cs
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Currency.Features.GettingPageCurrency.V1;
using CRM.Models;

public record GetPageCurrency(string? Search = "") : IQuery<GetPageCurrencyResult>
{
    public CommonGetPageReqDto? grpcReq { get; set; }
}
public record GetPageCurrencyResult(List<CurrencyResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageCurrencyValidator : AbstractValidator<GetPageCurrency>
{
    public GetPageCurrencyValidator()
    {
    }
}

public class GetPageCurrencyHandler : IQueryHandler<GetPageCurrency, GetPageCurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetPageCurrencyHandler> _logger;
    private readonly ISettings _settings;
    public GetPageCurrencyHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetPageCurrencyHandler> logger, ISettings settings)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
        _settings = settings;
    }

    public async System.Threading.Tasks.Task<GetPageCurrencyResult> Handle(GetPageCurrency request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageCurrency), request);
        int grpcReqPageSize = request.grpcReq?.PageSize ?? 0;
        int grpcReqPageIndex = request.grpcReq?.PageIndex ?? 0;
        int pageSize = grpcReqPageSize > _settings.MinPageSize && grpcReqPageSize < _settings.MaxPageSize ? grpcReqPageSize : _settings.DefaultPageSize;
        int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

        var query = _context.Set<CRM.Models.Currency>()
            .Where(x => string.IsNullOrEmpty(request.Search) || x.Code.Contains(request.Search) || x.Name.Contains(request.Search))
            .ApplyCrmFilters<CRM.Models.Currency, Guid>(request.grpcReq?.Filters ?? new(), _logger)
            .ApplyOrders<CRM.Models.Currency, Guid>(request.grpcReq?.Orders ?? new(), _logger);

        var count = await query.CountAsync(cancellationToken);
        var entries = (await query
            .OrderForPaging().Skip((pageIndex - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken))
            .Select(f => _mapper.Map<CurrencyResult>(f)).ToList();

        CommonPageInfoResDto pageInfo = new()
        {
            PageSize = pageSize,
            PageIndex = pageIndex,
            TotalItems = count,
            TotalPages = (int)Math.Ceiling((decimal)count / pageSize)
        };
        return new GetPageCurrencyResult(entries, pageInfo);
    }
}
