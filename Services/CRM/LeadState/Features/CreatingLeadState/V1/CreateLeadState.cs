using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.LeadState.Features.CreatingLeadState.V1;

using CRM.LeadsState;
using CRM.Models;



public record CreateLeadState(string? Code, string? Description, string? ArabicDescription) : ICommand<LeadStateResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record LeadStateCreatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;


public class CreateLeadStateValidator : AbstractValidator<CreateLeadState>

{
    public CreateLeadStateValidator()
    {
        RuleFor(x => x.Description).MinimumLength(3);
    }
}

public class CreateLeadStateHandler : ICommandHandler<CreateLeadState, LeadStateResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLeadStateHandler> _logger;
    private readonly IMapper _mapper;

    public CreateLeadStateHandler(ApplicationDbContext context, ILogger<CreateLeadStateHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadStateResult> Handle(CreateLeadState request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLeadState), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<LeadState>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.LeadStateAlreadyExistsException();
        }
        var entry = (await _context.AddAsync(_mapper.Map<LeadState>(request), cancellationToken)).Entity;
        var _event = _mapper.Map<LeadStateCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<LeadStateResult>(entry);
    }
}
