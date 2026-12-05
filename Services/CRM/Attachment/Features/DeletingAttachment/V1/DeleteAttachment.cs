using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Attachment.Features.DeletingAttachment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteAttachment(Guid Id) : ICommand<bool>;

public class DeleteAttachmentHandler : ICommandHandler<DeleteAttachment, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteAttachmentHandler> _logger;
    public DeleteAttachmentHandler(ApplicationDbContext context, ILogger<DeleteAttachmentHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteAttachment request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Attachment>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.Attachment>().Remove(entry);
        return true;
    }
}