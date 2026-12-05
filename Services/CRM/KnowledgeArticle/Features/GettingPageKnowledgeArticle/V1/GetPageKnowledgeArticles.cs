using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.KnowledgeArticle.Features.GettingPageKnowledgeArticle.V1;

/// <summary>One page of knowledge articles, searched by title, number, summary or category.</summary>
public record GetPageKnowledgeArticles(CommonGetPageReqDto Request) : IQuery<GetPageKnowledgeArticlesResult>;
public record GetPageKnowledgeArticlesResult(System.Collections.Generic.List<KnowledgeArticleResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageKnowledgeArticlesHandler : IQueryHandler<GetPageKnowledgeArticles, GetPageKnowledgeArticlesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageKnowledgeArticlesHandler> _logger;

    public GetPageKnowledgeArticlesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageKnowledgeArticlesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageKnowledgeArticlesResult> Handle(GetPageKnowledgeArticles request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.KnowledgeArticle>().AsNoTracking()
            .Where(x => search == null || x.Title.Contains(search) || (x.ArticleNumber != null && x.ArticleNumber.Contains(search)) || (x.Summary != null && x.Summary.Contains(search)) || (x.Category != null && x.Category.Contains(search)))
            .ApplyCrmFilters<CRM.Models.KnowledgeArticle, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.KnowledgeArticle, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageKnowledgeArticlesResult(rows.Select(x => KnowledgeArticleResult.From(x)).ToList(), pageInfo);
    }
}
