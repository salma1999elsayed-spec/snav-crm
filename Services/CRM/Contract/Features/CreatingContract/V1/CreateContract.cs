// CRM/Contract/Features/CreatingContract/V1/CreateContract.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Contract.Features.CreatingContract.V1;
using CRM.Models;

public record CreateContract(string ContractNumber, Guid AccountId, Guid? OpportunityId, DateTime? StartDate, DateTime? EndDate,
    string Status, string? RenewalTerms, decimal? ContractValue, string? Description = null) : ICommand<ContractResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record ContractCreatedDomainEvent(Guid Id, string ContractNumber, Guid AccountId, Guid? OpportunityId, DateTime? StartDate, DateTime? EndDate,
    string Status, string? RenewalTerms, decimal? ContractValue) : IDomainEvent;

public class CreateContractValidator : AbstractValidator<CreateContract>
{
    public CreateContractValidator()
    {
        // The number is given by the server (CT-00001 and up) when none is sent.
        RuleFor(x => x.ContractNumber).MaximumLength(50);
        RuleFor(x => x.AccountId).NotEmpty();
        RuleFor(x => x.StartDate).NotNull().WithMessage("Enter the contract start date.");
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate).When(x => x.StartDate.HasValue && x.EndDate.HasValue)
            .WithMessage("The contract cannot end before it starts.");
        RuleFor(x => x.Status).Must(s => string.IsNullOrWhiteSpace(s) || ContractStatuses.All.Contains(s))
            .WithMessage($"Status must be one of: {string.Join(", ", ContractStatuses.All)}.");
        RuleFor(x => x.ContractValue).GreaterThanOrEqualTo(0).When(x => x.ContractValue.HasValue).WithMessage("The contract value cannot be negative.");
        RuleFor(x => x.Description).MaximumLength(2000);
    }
}

public class CreateContractHandler : ICommandHandler<CreateContract, ContractResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateContractHandler> _logger;
    private readonly IMapper _mapper;
    private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
    public CreateContractHandler(ApplicationDbContext context, ILogger<CreateContractHandler> logger, IMapper mapper,
        BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<ContractResult> Handle(CreateContract request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateContract), request);
        Guard.Against.Null(request, nameof(request));

        var accountExists = await _context.Set<Account>().AnyAsync(x => x.Id == request.AccountId, cancellationToken);
        if (!accountExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})");

        var number = string.IsNullOrWhiteSpace(request.ContractNumber)
            ? await NextNumberAsync(cancellationToken)
            : request.ContractNumber.Trim();
        var status = string.IsNullOrWhiteSpace(request.Status) ? ContractStatuses.Draft : request.Status;
        var newEntity = new CRM.Models.Contract(number, request.AccountId, request.OpportunityId, request.StartDate,
            request.EndDate, status, request.RenewalTerms, request.ContractValue)
        {
            Id = request.Id,
            Description = request.Description?.Trim(),
            ActivatedDate = status == ContractStatuses.Activated ? DateTime.UtcNow : null,
            CreatedAt = DateTime.UtcNow,
            CreatedBy = _userProvider.GetCurrentUserId() ?? "0",
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<ContractCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        await _context.SaveChangesAsync(cancellationToken);
        var accountName = await _context.Set<Account>().Where(a => a.Id == entry.AccountId).Select(a => a.Name ?? a.Description).FirstOrDefaultAsync(cancellationToken);
        return _mapper.Map<ContractResult>(entry) with { AccountName = accountName };
    }

    /// <summary>CT-00001 and up: one past the highest number in use.</summary>
    private async System.Threading.Tasks.Task<string> NextNumberAsync(CancellationToken cancellationToken)
    {
        var numbers = await _context.Set<CRM.Models.Contract>().AsNoTracking()
            .Where(c => c.ContractNumber.StartsWith("CT-")).Select(c => c.ContractNumber).ToListAsync(cancellationToken);
        var highest = numbers.Select(n => int.TryParse(n.Substring(3), out var v) ? v : 0).DefaultIfEmpty(0).Max();
        return $"CT-{highest + 1:D5}";
    }
}