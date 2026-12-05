using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.AccountClassification.Features.UpdatingAccountClassification.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record UpdateAccountClassification(Guid Id, string? Code, string? Description, string? ArabicDescription) : ICommand<AccountClassificationResult>, IInternalCommand;
public record AccountClassificationUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class UpdateAccountClassificationValidator : AbstractValidator<UpdateAccountClassification>
{
    public UpdateAccountClassificationValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("ID is Required");
    }
}

public class UpdateAccountClassificationHandler : ICommandHandler<UpdateAccountClassification, AccountClassificationResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateAccountClassificationHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateAccountClassificationHandler(ApplicationDbContext context, ILogger<UpdateAccountClassificationHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountClassificationResult> Handle(UpdateAccountClassification request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.AccountClassification>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var entry = exist with
        {
            Code = request.Code,
            Description = request.Description,
            ArabicDescription = request.ArabicDescription
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<AccountClassificationUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<AccountClassificationResult>(entry);
    }
}