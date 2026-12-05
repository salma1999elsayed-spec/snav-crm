using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.AccountClassification.Features.CreatingAccountClassification.V1;
using CRM.Models;

public record CreateAccountClassification(string? Code, string? Description, string? ArabicDescription) : ICommand<AccountClassificationResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record AccountClassificationCreatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class CreateAccountClassificationValidator : AbstractValidator<CreateAccountClassification>
{
    public CreateAccountClassificationValidator()
    {
        RuleFor(x => x.Description).MinimumLength(3);
    }
}

public class CreateAccountClassificationHandler : ICommandHandler<CreateAccountClassification, AccountClassificationResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAccountClassificationHandler> _logger;
    private readonly IMapper _mapper;
    public CreateAccountClassificationHandler(ApplicationDbContext context, ILogger<CreateAccountClassificationHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountClassificationResult> Handle(CreateAccountClassification request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateAccountClassification), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<CRM.Models.AccountClassification>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.AccountClassificationAlreadyExistsException();
        }

        var newEntity = new CRM.Models.AccountClassification(request.Code, request.Description!, request.ArabicDescription);
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<AccountClassificationCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<AccountClassificationResult>(entry);
    }
}