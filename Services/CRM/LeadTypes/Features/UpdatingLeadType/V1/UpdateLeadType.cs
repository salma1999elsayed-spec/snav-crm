using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadType.Features.UpdatingLeadType.V1;
using CRM.Models;

public record UpdateLeadType(Guid Id,string? Code , string? Description, string? ArabicDescription) : ICommand<LeadTypesResult>, IInternalCommand;



public record LeadTypeUpdatedDomainEvent: LeadTypesResult, IDomainEvent;

public class UpdateLeadTypeValidator : AbstractValidator<UpdateLeadType>
{
    public UpdateLeadTypeValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public class UpdateLeadTypeHandler : ICommandHandler<UpdateLeadType, LeadTypesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateLeadTypeHandler> _logger;
    private readonly IMapper _mapper;

    public UpdateLeadTypeHandler(ApplicationDbContext context, ILogger<UpdateLeadTypeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadTypesResult> Handle(UpdateLeadType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateLeadType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<LeadType>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        var entry = exist with
        {
            
            Id = request.Id,
            ArabicDescription = request.ArabicDescription,
            Description = request.Description,
            Code = request.Code
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<LeadTypeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LeadTypesResult>(entry);
    }
}
