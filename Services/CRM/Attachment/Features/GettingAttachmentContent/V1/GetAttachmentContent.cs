// CRM/Attachment/Features/GettingAttachmentContent/V1/GetAttachmentContent.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Attachment.Features.GettingAttachmentContent.V1;

/// <summary>Downloads a file the server keeps.</summary>
public record GetAttachmentContent(Guid Id) : IQuery<AttachmentContentResult>;

public class GetAttachmentContentHandler : IQueryHandler<GetAttachmentContent, AttachmentContentResult>
{
    private readonly ApplicationDbContext _context;

    public GetAttachmentContentHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<AttachmentContentResult> Handle(GetAttachmentContent request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var file = await _context.Set<CRM.Models.Attachment>()
            .Where(a => a.Id == request.Id)
            .Select(a => new { a.FileName, a.ContentType, a.Content })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (file.Content is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This attachment is a link; the server does not keep the file.");
        return new AttachmentContentResult(file.FileName, file.ContentType, file.Content);
    }
}
