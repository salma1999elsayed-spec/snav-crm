using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.AccountLifecycleStatus.Features.CreatingAccountLifecycleStatus.V1;
using CRM.Models;

public record CreateAccountLifecycleStatus(string? Code, string? Description, string? ArabicDescription) : ICommand<AccountLifecycleStatusResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record AccountLifecycleStatusCreatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class CreateAccountLifecycleStatusValidator : AbstractValidator<CreateAccountLifecycleStatus>
{
    public CreateAccountLifecycleStatusValidator()
    {
        RuleFor(x => x.Description).MinimumLength(3);
    }
}

public class CreateAccountLifecycleStatusHandler : ICommandHandler<CreateAccountLifecycleStatus, AccountLifecycleStatusResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAccountLifecycleStatusHandler> _logger;
    private readonly IMapper _mapper;
    public CreateAccountLifecycleStatusHandler(ApplicationDbContext context, ILogger<CreateAccountLifecycleStatusHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountLifecycleStatusResult> Handle(CreateAccountLifecycleStatus request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateAccountLifecycleStatus), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<CRM.Models.AccountLifecycleStatus>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.AccountLifecycleStatusAlreadyExistsException();
        }

        var newEntity = new CRM.Models.AccountLifecycleStatus(request.Code, request.Description!, request.ArabicDescription);
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<AccountLifecycleStatusCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<AccountLifecycleStatusResult>(entry);
    }
}