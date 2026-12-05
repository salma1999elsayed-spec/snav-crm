// CRM/KnowledgeArticle/Features/DeletingKnowledgeArticle/V1/DeleteKnowledgeArticle.cs

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.KnowledgeArticle.Features.DeletingKnowledgeArticle.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteKnowledgeArticle(Guid Id) : ICommand<bool>;

public class DeleteKnowledgeArticleHandler : ICommandHandler<DeleteKnowledgeArticle, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteKnowledgeArticleHandler> _logger;
    public DeleteKnowledgeArticleHandler(ApplicationDbContext context, ILogger<DeleteKnowledgeArticleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteKnowledgeArticle request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.KnowledgeArticle>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.KnowledgeArticle>().Remove(entry);
        return true;
    }
}