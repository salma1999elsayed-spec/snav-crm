using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.CaseArticle.Features.GettingPageCaseArticle.V1;

/// <summary>One page of the knowledge articles attached to a case.</summary>
public record GetPageCaseArticles(CommonGetPageReqDto Request) : IQuery<GetPageCaseArticlesResult>;
public record GetPageCaseArticlesResult(System.Collections.Generic.List<CaseArticleResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageCaseArticlesHandler : IQueryHandler<GetPageCaseArticles, GetPageCaseArticlesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageCaseArticlesHandler> _logger;

    public GetPageCaseArticlesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageCaseArticlesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageCaseArticlesResult> Handle(GetPageCaseArticles request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.CaseArticle>().AsNoTracking()
            .Include(x => x.KnowledgeArticle)
            .Where(x => search == null || x.KnowledgeArticle != null && x.KnowledgeArticle.Title.Contains(search))
            .ApplyCrmFilters<CRM.Models.CaseArticle, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.CaseArticle, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageCaseArticlesResult(rows.Select(x => _mapper.Map<CaseArticleResult>(x)).ToList(), pageInfo);
    }
}
