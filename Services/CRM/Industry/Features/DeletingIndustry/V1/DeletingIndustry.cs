using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Industry.Features.DeletingIndustry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteIndustry(Guid Id) : ICommand<bool>;

public class DeleteIndustryHandler : ICommandHandler<DeleteIndustry, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteIndustryHandler> _logger;
    public DeleteIndustryHandler(ApplicationDbContext context, ILogger<DeleteIndustryHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeleteIndustry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Industry>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.Industry>().Remove(entry);
        return true;
    }
}