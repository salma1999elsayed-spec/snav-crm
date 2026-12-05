using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.Industry.Features.UpdatingIndustry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record UpdateIndustry(Guid Id, string? Code, string? Description, string? ArabicDescription) : ICommand<IndustryResult>, IInternalCommand;
public record IndustryUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription) : IDomainEvent;

public class UpdateIndustryValidator : AbstractValidator<UpdateIndustry>
{
    public UpdateIndustryValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("ID is Required");
    }
}

public class UpdateIndustryHandler : ICommandHandler<UpdateIndustry, IndustryResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateIndustryHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateIndustryHandler(ApplicationDbContext context, ILogger<UpdateIndustryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<IndustryResult> Handle(UpdateIndustry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Industry>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var entry = exist with
        {
            Code = request.Code,
            Description = request.Description,
            ArabicDescription = request.ArabicDescription
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<IndustryUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<IndustryResult>(entry);
    }
}