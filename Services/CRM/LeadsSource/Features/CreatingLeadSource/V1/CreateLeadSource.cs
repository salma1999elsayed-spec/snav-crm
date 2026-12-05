using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.LeadsSource.Features.CreatingLeadSource.V1;

using CRM.LeadsState;
using CRM.Models;
public record CreateLeadSource(string? Code, string? Description, string? ArabicDescription) : ICommand<LeadStateResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}



public record LeadSourceCreatedDomainEvent(Guid Id,string? Code, string? Description, string? ArabicDescription) :   IDomainEvent;

public class CreateLeadSourceValidator : AbstractValidator<CreateLeadSource>
{
    public CreateLeadSourceValidator()
    {
        RuleFor(x => x.Description).MinimumLength(3);
    }
}

public class CreateLeadSourceHandler : ICommandHandler<CreateLeadSource, LeadStateResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLeadSourceHandler> _logger;
    private readonly IMapper _mapper;

    public CreateLeadSourceHandler(ApplicationDbContext context, ILogger<CreateLeadSourceHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadStateResult> Handle(CreateLeadSource request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLeadSource), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<LeadSource>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("LeadSource Id already exists!");
            throw new Exceptions.LeadSourceAlreadyExistsException();
        }
        var entry = (await _context.AddAsync(_mapper.Map<LeadSource>(request)), cancellationToken).Item1.Entity;

        var _event = _mapper.Map<LeadSourceCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LeadStateResult>(entry);
    }
}
