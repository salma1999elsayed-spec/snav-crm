using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ActivityContactAttendee.Features.DeletingActivityContactAttendee.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteActivityContactAttendee(Guid Id) : ICommand<bool>;

public class DeleteActivityContactAttendeeHandler : ICommandHandler<DeleteActivityContactAttendee, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteActivityContactAttendeeHandler> _logger;
    public DeleteActivityContactAttendeeHandler(ApplicationDbContext context, ILogger<DeleteActivityContactAttendeeHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteActivityContactAttendee request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.ActivityContactAttendee>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.ActivityContactAttendee>().Remove(entry);
        return true;
    }
}