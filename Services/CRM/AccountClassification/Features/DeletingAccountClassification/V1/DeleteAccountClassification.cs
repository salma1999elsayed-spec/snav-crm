using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountClassification.Features.DeletingAccountClassification.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteAccountClassification(Guid Id) : ICommand<bool>;

public class DeleteAccountClassificationHandler : ICommandHandler<DeleteAccountClassification, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteAccountClassificationHandler> _logger;
    public DeleteAccountClassificationHandler(ApplicationDbContext context, ILogger<DeleteAccountClassificationHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeleteAccountClassification request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.AccountClassification>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.AccountClassification>().Remove(entry);
        return true;
    }
}