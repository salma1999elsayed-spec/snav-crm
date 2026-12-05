using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.LeadType.Features.CreatingLeadType.V1;
using CRM.Models;

public record CreateLeadType(string? Code, string? Description, string? ArabicDescription) : ICommand<LeadTypesResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}



public record LeadTypeCreatedDomainEvent: LeadTypesResult , IDomainEvent;

public class CreateLeadTypeValidator : AbstractValidator<CreateLeadType>
{
    public CreateLeadTypeValidator()
    {
        RuleFor(x => x.ArabicDescription).NotEmpty().WithMessage(" ArabicDescription is Required");
        //RuleFor()
    }
}

public class CreateLeadTypeHandler : ICommandHandler<CreateLeadType, LeadTypesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLeadTypeHandler> _logger;
    private readonly IMapper _mapper;

    public CreateLeadTypeHandler(ApplicationDbContext context, ILogger<CreateLeadTypeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadTypesResult> Handle(CreateLeadType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLeadType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<LeadType>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.LeadTypeAlreadyExistsException();
        }
        var entry = (await _context.AddAsync(_mapper.Map<LeadType>(request)), cancellationToken).Item1.Entity;

        var _event = _mapper.Map<LeadTypeCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LeadTypesResult>(entry);
    }
}
