using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ActivityLeadAttendee.Features.DeletingActivityLeadAttendee.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteActivityLeadAttendee(Guid Id) : ICommand<bool>;

public class DeleteActivityLeadAttendeeHandler : ICommandHandler<DeleteActivityLeadAttendee, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteActivityLeadAttendeeHandler> _logger;
    public DeleteActivityLeadAttendeeHandler(ApplicationDbContext context, ILogger<DeleteActivityLeadAttendeeHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteActivityLeadAttendee request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.ActivityLeadAttendee>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.ActivityLeadAttendee>().Remove(entry);
        return true;
    }
}