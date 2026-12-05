// CRM/OpportunityContactRole/Features/CreatingOpportunityContactRole/V1/CreateOpportunityContactRole.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.OpportunityContactRole.Features.CreatingOpportunityContactRole.V1;
using CRM.Models;

public record CreateOpportunityContactRole(Guid OpportunityId, Guid ContactId, string Role, bool IsPrimary) : ICommand<OpportunityContactRoleResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record OpportunityContactRoleCreatedDomainEvent(Guid Id, Guid OpportunityId, Guid ContactId, string Role, bool IsPrimary) : IDomainEvent;

public class CreateOpportunityContactRoleValidator : AbstractValidator<CreateOpportunityContactRole>
{
    public CreateOpportunityContactRoleValidator()
    {
        RuleFor(x => x.OpportunityId).NotEmpty();
        RuleFor(x => x.ContactId).NotEmpty();
        RuleFor(x => x.Role).NotEmpty();
    }
}

public class CreateOpportunityContactRoleHandler : ICommandHandler<CreateOpportunityContactRole, OpportunityContactRoleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOpportunityContactRoleHandler> _logger;
    private readonly IMapper _mapper;
    public CreateOpportunityContactRoleHandler(ApplicationDbContext context, ILogger<CreateOpportunityContactRoleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OpportunityContactRoleResult> Handle(CreateOpportunityContactRole request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunityContactRole), request);
        Guard.Against.Null(request, nameof(request));

        var opportunityExists = await _context.Set<Opportunity>().AnyAsync(x => x.Id == request.OpportunityId, cancellationToken);
        if (!opportunityExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Opportunity with this Id ({request.OpportunityId})");

        var contactExists = await _context.Set<Contact>().AnyAsync(x => x.Id == request.ContactId, cancellationToken);
        if (!contactExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Contact with this Id ({request.ContactId})");

        var duplicate = await _context.Set<CRM.Models.OpportunityContactRole>()
            .AnyAsync(x => x.OpportunityId == request.OpportunityId && x.ContactId == request.ContactId, cancellationToken);
        if (duplicate)
            throw new Exceptions.OpportunityContactRoleAlreadyExistsException();

        // Enforce only one Primary per Opportunity
        if (request.IsPrimary)
        {
            var existingPrimaries = await _context.Set<CRM.Models.OpportunityContactRole>()
                .Where(x => x.OpportunityId == request.OpportunityId && x.IsPrimary)
                .ToListAsync(cancellationToken);
            foreach (var p in existingPrimaries)
                p.IsPrimary = false;
        }

        var newEntity = new CRM.Models.OpportunityContactRole(request.OpportunityId, request.ContactId, request.Role, request.IsPrimary)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);

        var _event = _mapper.Map<OpportunityContactRoleCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<OpportunityContactRoleResult>(entry);
    }
}