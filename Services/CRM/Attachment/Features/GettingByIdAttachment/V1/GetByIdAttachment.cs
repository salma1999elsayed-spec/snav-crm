using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Attachment.Features.GettingByIdAttachment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdAttachment(Guid Id) : IQuery<AttachmentResult>;

public class GetByIdAttachmentHandler : IQueryHandler<GetByIdAttachment, AttachmentResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdAttachmentHandler> _logger;
    public GetByIdAttachmentHandler(ApplicationDbContext context, ILogger<GetByIdAttachmentHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<AttachmentResult> Handle(GetByIdAttachment request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Attachment>()
            .Where(t => t.Id == request.Id)
            .Select(AttachmentProjection.WithoutContent)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return entry;
    }
}