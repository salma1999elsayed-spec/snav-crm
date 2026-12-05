// CRM/KnowledgeArticle/Features/GettingAllKnowledgeArticle/V1/GetAllKnowledgeArticle.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.KnowledgeArticle.Features.GettingAllKnowledgeArticle.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllKnowledgeArticle(string? Category, bool? PublishedOnly) : IQuery<System.Collections.Generic.List<KnowledgeArticleResult>>;

public class GetAllKnowledgeArticleHandler : IQueryHandler<GetAllKnowledgeArticle, System.Collections.Generic.List<KnowledgeArticleResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllKnowledgeArticleHandler> _logger;
    public GetAllKnowledgeArticleHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllKnowledgeArticleHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<KnowledgeArticleResult>> Handle(GetAllKnowledgeArticle request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.KnowledgeArticle>().AsQueryable();
        if (!string.IsNullOrWhiteSpace(request.Category)) query = query.Where(x => x.Category == request.Category);
        if (request.PublishedOnly == true) query = query.Where(x => x.IsPublished);

        var entries = await query.ToListAsync(cancellationToken);
        return entries.Select(KnowledgeArticleResult.From).ToList();
    }
}