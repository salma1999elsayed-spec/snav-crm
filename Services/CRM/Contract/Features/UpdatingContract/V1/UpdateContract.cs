// CRM/Contract/Features/UpdatingContract/V1/UpdateContract.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Contract.Features.UpdatingContract.V1;
using CRM.Models;

public record UpdateContract(Guid Id, DateTime? StartDate, DateTime? EndDate, string Status, string? RenewalTerms, decimal? ContractValue,
    // Null keeps the description, empty clears it.
    string? Description = null)
    : ICommand<ContractResult>, IInternalCommand;
public record ContractUpdatedDomainEvent(Guid Id, string ContractNumber, Guid AccountId, Guid? OpportunityId, DateTime? StartDate, DateTime? EndDate,
    string Status, string? RenewalTerms, decimal? ContractValue) : IDomainEvent;

public class UpdateContractValidator : AbstractValidator<UpdateContract>
{
    public UpdateContractValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate).When(x => x.StartDate.HasValue && x.EndDate.HasValue)
            .WithMessage("The contract cannot end before it starts.");
        RuleFor(x => x.ContractValue).GreaterThanOrEqualTo(0).When(x => x.ContractValue.HasValue).WithMessage("The contract value cannot be negative.");
        RuleFor(x => x.Description).MaximumLength(2000);
    }
}

public class UpdateContractHandler : ICommandHandler<UpdateContract, ContractResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateContractHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateContractHandler(ApplicationDbContext context, ILogger<UpdateContractHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<ContractResult> Handle(UpdateContract request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Contract>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var status = string.IsNullOrWhiteSpace(request.Status) ? exist.Status : request.Status;
        if (status != exist.Status && !ContractStatuses.Next(exist.Status).Contains(status))
        {
            var next = ContractStatuses.Next(exist.Status);
            throw new BuildingBlocks.Exceptions.ConflictException(next.Length == 0
                ? $"A {exist.Status} contract is final."
                : $"A contract in \"{exist.Status}\" can only move to {string.Join(" or ", next.Select(s => $"\"{s}\""))}.");
        }
        var description = request.Description is null ? exist.Description : request.Description.Trim();
        var termsChanged = request.StartDate != exist.StartDate || request.EndDate != exist.EndDate
            || request.ContractValue != exist.ContractValue || (request.RenewalTerms ?? "") != (exist.RenewalTerms ?? "")
            || (description ?? "") != (exist.Description ?? "");
        if (termsChanged && !ContractStatuses.TermsEditable(exist.Status))
        {
            throw new BuildingBlocks.Exceptions.ConflictException(
                $"An {exist.Status} contract cannot be edited. Its terms are fixed once it is activated.");
        }
        var entry = exist with
        {
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Status = status,
            RenewalTerms = request.RenewalTerms,
            ContractValue = request.ContractValue,
            Description = description,
            ActivatedDate = status == ContractStatuses.Activated && exist.Status != ContractStatuses.Activated ? DateTime.UtcNow : exist.ActivatedDate,
            LastModified = DateTime.UtcNow,
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<ContractUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        var accountName = await _context.Set<Account>().Where(a => a.Id == entry.AccountId).Select(a => a.Name ?? a.Description)
            .FirstOrDefaultAsync(cancellationToken);
        return _mapper.Map<ContractResult>(entry) with { AccountName = accountName };
    }
}