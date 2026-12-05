using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.AccountLifecycleStatus.Features.UpdatingAccountLifecycleStatus.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record UpdateAccountLifecycleStatus(Guid Id, string? Code, string? Description, string? ArabicDescription) : ICommand<AccountLifecycleStatusResult>, IInternalCommand;
public record AccountLifecycleStatusUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class UpdateAccountLifecycleStatusValidator : AbstractValidator<UpdateAccountLifecycleStatus>
{
    public UpdateAccountLifecycleStatusValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("ID is Required");
    }
}

public class UpdateAccountLifecycleStatusHandler : ICommandHandler<UpdateAccountLifecycleStatus, AccountLifecycleStatusResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateAccountLifecycleStatusHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateAccountLifecycleStatusHandler(ApplicationDbContext context, ILogger<UpdateAccountLifecycleStatusHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountLifecycleStatusResult> Handle(UpdateAccountLifecycleStatus request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.AccountLifecycleStatus>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var entry = exist with
        {
            Code = request.Code,
            Description = request.Description,
            ArabicDescription = request.ArabicDescription
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<AccountLifecycleStatusUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<AccountLifecycleStatusResult>(entry);
    }
}