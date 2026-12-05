using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadState.Features.UpdatingLeadState.V1;

using CRM.LeadsState;
using CRM.Models;

public record UpdateLeadState(Guid Id, string? Code, string? Description, string? ArabicDescription) : ICommand<LeadStateResult>, IInternalCommand;
public record LeadStateUpdatedDomainEvent: LeadStateResult, IDomainEvent;

public class UpdateLeadStateValidator : AbstractValidator<UpdateLeadState>
{
    public UpdateLeadStateValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("ID is Required");

        RuleFor(x => x.ArabicDescription).NotEmpty().WithMessage("ArabicDescription is Required");
    }
}

public class UpdateLeadStateHandler : ICommandHandler<UpdateLeadState, LeadStateResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateLeadStateHandler> _logger;
    private readonly IMapper _mapper;

    public UpdateLeadStateHandler(ApplicationDbContext context, ILogger<UpdateLeadStateHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<LeadStateResult> Handle(UpdateLeadState request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateLeadState), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<LeadState>().FindAsync(request.Id, cancellationToken);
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


        var _event = _mapper.Map<LeadStateUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LeadStateResult>(entry);
    }
}
