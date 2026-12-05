using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;

namespace CRM.Task.Features.SendingReminders.V1;

/// <summary>
/// Sends the task and meeting reminders that are due in the current tenant. A command, so its
/// notifications go out through the same pipeline as any other saved change.
/// </summary>
public record SendDueReminders : ICommand<int>, IInternalCommand;

public class SendDueRemindersHandler : ICommandHandler<SendDueReminders, int>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<SendDueRemindersHandler> _logger;

    public SendDueRemindersHandler(ApplicationDbContext context, ILogger<SendDueRemindersHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<int> Handle(SendDueReminders request, CancellationToken cancellationToken)
    {
        var sent = await ActivityReminders.SendDueAsync(_context, DateTime.UtcNow, cancellationToken);
        if (sent > 0) { _logger.LogInformation("Sent {Count} task and meeting reminders", sent); }
        return sent;
    }
}
