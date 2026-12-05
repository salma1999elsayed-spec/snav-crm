// CRM/DiscountApproval/Features/DecidingDiscountApproval/V1/DecideDiscountApproval.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Messaging;
namespace CRM.DiscountApproval.Features.DecidingDiscountApproval.V1;
using BuildingBlocks.Core.Event;
using CRM.Models;
using BuildingBlocks.Web;
public record DecideDiscountApproval(Guid Id, bool Approve, string? ApproverId, string? Comments) : ICommand<DiscountApprovalResult>, IInternalCommand;
public class DecideDiscountApprovalValidator : AbstractValidator<DecideDiscountApproval>
{
    public DecideDiscountApprovalValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}
public class DecideDiscountApprovalHandler : ICommandHandler<DecideDiscountApproval, DiscountApprovalResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DecideDiscountApprovalHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public DecideDiscountApprovalHandler(ApplicationDbContext context, ILogger<DecideDiscountApprovalHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }
    public async System.Threading.Tasks.Task<DiscountApprovalResult> Handle(DecideDiscountApproval request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var approval = await _context.Set<CRM.Models.DiscountApproval>().FindAsync(request.Id, cancellationToken);
        if (approval is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (approval.Status != "Pending")
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This approval request has already been decided.");
        var userId = _userProvider.GetCurrentUserId();
        if (!await DiscountApprovalPolicy.CanDecideAsync(_context, userId, approval.RequestedBy, cancellationToken))
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the requester's manager can approve or reject this discount.");
        if (!request.Approve && string.IsNullOrWhiteSpace(request.Comments))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Give a reason when rejecting a discount.");
        approval.Status = request.Approve ? "Approved" : "Rejected";
        // The approver is whoever is signed in, never an id the caller sends.
        approval.ApproverId = userId;
        approval.Comments = request.Comments;
        approval.DecisionDate = DateTime.UtcNow;
        var opportunity = await _context.Set<Opportunity>().FindAsync(approval.OpportunityId, cancellationToken);
        if (opportunity is not null)
        {
            var targetStateDescription = request.Approve ? "Open" : "Rejected";
            var targetStateId = await _context.Set<CRM.OpportunityState.Models.OpportunityState>()
      .Where(x => x.Name == targetStateDescription)
      .Select(x => (Guid?)x.Id)
      .FirstOrDefaultAsync(cancellationToken);
            if (targetStateId.HasValue)
                opportunity.OpportunityStateId = targetStateId.Value;
        }
        var notification = new CRM.Models.Notification(
    approval.RequestedBy ?? "0",
    request.Approve ? "Discount Approved" : "Discount Rejected",
    $"Your discount request ({approval.DiscountPercent}%) has been {approval.Status}",
    "Opportunity",
    approval.OpportunityId
);
        await _context.AddAsync(notification, cancellationToken);

        // ── Email notification via the existing Mail Service infrastructure ──
        if (!string.IsNullOrWhiteSpace(approval.RequestedBy))
        {
            var requesterAccount = await _context.Set<Account>()
                .FirstOrDefaultAsync(a => a.OwnerName == approval.RequestedBy, cancellationToken);
            if (requesterAccount is null && opportunity is not null && opportunity.AccountId.HasValue)
            {
                requesterAccount = await _context.Set<Account>().FindAsync(opportunity.AccountId.Value, cancellationToken);
            }
            if (requesterAccount is not null && !string.IsNullOrWhiteSpace(requesterAccount.Email))
            {
                var emailEvent = new RequestForSendMailCreatedDomainEvent
                {
                    ToName = requesterAccount.OwnerName,
                    ToAddress = requesterAccount.Email,
                    Subject = request.Approve ? "Discount Approved" : "Discount Rejected",
                    Content = $"<p>Your discount request ({approval.DiscountPercent}%) has been {approval.Status}.</p><p>Comments: {request.Comments}</p>"
                };
                approval.AddDomainEvent(emailEvent);
            }
        }
        // ── End Email notification ──

        await _context.SaveChangesAsync(cancellationToken);
        return DiscountApprovalResult.From(approval) with { CanDecide = false };
    }
}