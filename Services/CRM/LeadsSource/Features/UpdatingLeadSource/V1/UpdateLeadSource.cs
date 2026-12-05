using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadsSource.Features.UpdatingLeadSource.V1;
using CRM.Models;

public record UpdateLeadSource(Guid Id,string? Code, string? Description, string? ArabicDescription) : ICommand<LeadSourceResult>, IInternalCommand;



public record LeadSourceUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) :  IDomainEvent;

public class UpdateLeadSourceValidator : AbstractValidator<UpdateLeadSource>
{
    public UpdateLeadSourceValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
        RuleFor(x => x.Description).NotEmpty().WithMessage("{PropertyName} must not be null");
    }
}

public class UpdateLeadSourceHandler : ICommandHandler<UpdateLeadSource, LeadSourceResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateLeadSourceHandler> _logger;
    private readonly IMapper _mapper;

    public UpdateLeadSourceHandler(ApplicationDbContext context, ILogger<UpdateLeadSourceHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadSourceResult> Handle(UpdateLeadSource request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateLeadSource), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<LeadSource>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        var entry = exist with
        {
            Description = request.Description,
            ArabicDescription = request.ArabicDescription,
            Id = request.Id,

        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<LeadSourceUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LeadSourceResult>(entry);
    }
}
