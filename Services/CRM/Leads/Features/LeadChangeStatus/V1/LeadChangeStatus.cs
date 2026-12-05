using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using CRM.Leads.Features.UpdatingLead.V1;
using CRM.Models;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using static Grpc.Core.Metadata;

namespace CRM.Leads.Features.LeadChangeStatus.V1
{
    public record ChangeLeadStatus(Guid Id, Guid LeadStateId) : ICommand<LeadResult>, IInternalCommand;

    public record LeadUpdatedStateDomainEven: LeadResult, IDomainEvent;

    public class ChangeLeadStatusValidator : AbstractValidator<ChangeLeadStatus>
    {
        public ChangeLeadStatusValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
            RuleFor(x => x.LeadStateId).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    public class ChangeLeadStatusHandler : ICommandHandler<ChangeLeadStatus, LeadResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ChangeLeadStatusHandler> _logger;
        private readonly IMapper _mapper;

        public ChangeLeadStatusHandler(ApplicationDbContext context, ILogger<ChangeLeadStatusHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadResult> Handle(ChangeLeadStatus request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(ChangeLeadStatus), request);
            Guard.Against.Null(request, nameof(request));

            var lead = await _context.Set<Lead>().FindAsync(request.Id, cancellationToken);
            if (lead == null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }


            if (lead.IsConverted)
            {
                throw new BuildingBlocks.Exceptions.ConflictException("This Lead has already been converted and is Read-Only. Its status can no longer be changed.");
            }
            // Check if LeadStatusId is valid (you might want to have a LeadStatus table)
            // Ensure to add proper validation logic for LeadStatusId
            // Update LeadStatus
            // Converted is reached by converting the lead, which also creates its Account, Contact and
            // Opportunity. Choosing it as a status left a lead that read Converted and had become nothing.
            var target = await _context.Set<CRM.Models.LeadState>().FirstOrDefaultAsync(s => s.Id == request.LeadStateId, cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead State with this Id ({request.LeadStateId})");
            if (CRM.Leads.LeadStatusRules.IsConvertedState(target.Description))
            {
                throw new BuildingBlocks.Exceptions.ConflictException("A lead becomes Converted only by converting it. Use Convert instead.");
            }
            lead.LeadStateId = request.LeadStateId;
            _context.Entry(lead).State = EntityState.Modified;
            // Save changes
            await _context.SaveChangesAsync(cancellationToken);
            var _event = _mapper.Map<LeadUpdatedStateDomainEven>(lead);
            lead.AddDomainEvent(_event);
            var result = _mapper.Map<LeadResult>(lead);
            return result;
        }
    }

}
