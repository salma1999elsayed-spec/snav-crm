using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Industry.Features.CreatingIndustry.V1;
using CRM.Models;

public record CreateIndustry(string? Code, string? Description, string? ArabicDescription) : ICommand<IndustryResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record IndustryCreatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class CreateIndustryValidator : AbstractValidator<CreateIndustry>
{
    public CreateIndustryValidator()
    {
        RuleFor(x => x.Description).MinimumLength(3);
    }
}

public class CreateIndustryHandler : ICommandHandler<CreateIndustry, IndustryResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateIndustryHandler> _logger;
    private readonly IMapper _mapper;
    public CreateIndustryHandler(ApplicationDbContext context, ILogger<CreateIndustryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<IndustryResult> Handle(CreateIndustry request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateIndustry), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<CRM.Models.Industry>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.IndustryAlreadyExistsException();
        }

        var newEntity = new CRM.Models.Industry(request.Code, request.Description!, request.ArabicDescription);
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<IndustryCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<IndustryResult>(entry);
    }
}