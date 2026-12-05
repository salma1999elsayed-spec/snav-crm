// CRM/CaseArticle/Features/DeletingCaseArticle/V1/DeleteCaseArticle.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CaseArticle.Features.DeletingCaseArticle.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteCaseArticle(Guid Id) : ICommand<bool>;

public class DeleteCaseArticleHandler : ICommandHandler<DeleteCaseArticle, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteCaseArticleHandler> _logger;
    public DeleteCaseArticleHandler(ApplicationDbContext context, ILogger<DeleteCaseArticleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCaseArticle request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.CaseArticle>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.CaseArticle>().Remove(entry);
        return true;
    }
}