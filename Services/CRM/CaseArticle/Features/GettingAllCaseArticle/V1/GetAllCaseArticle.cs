// CRM/CaseArticle/Features/GettingAllCaseArticle/V1/GetAllCaseArticle.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CaseArticle.Features.GettingAllCaseArticle.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllCaseArticle(Guid CaseId) : IQuery<System.Collections.Generic.List<CaseArticleResult>>;

public class GetAllCaseArticleHandler : IQueryHandler<GetAllCaseArticle, System.Collections.Generic.List<CaseArticleResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCaseArticleHandler> _logger;
    public GetAllCaseArticleHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCaseArticleHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CaseArticleResult>> Handle(GetAllCaseArticle request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.CaseArticle>()
            .Include(x => x.KnowledgeArticle)
            .Where(x => x.CaseId == request.CaseId)
            .ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CaseArticleResult>>(entries);
    }
}