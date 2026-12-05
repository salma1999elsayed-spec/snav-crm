using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;

using CRM.Data;
using FluentValidation; 

namespace CRM.Leads.Features.DeleteingLead.V1
{
    using CRM.Models;

    public record DeleteLead(Guid Id) : ICommand<LeadResult>, IInternalCommand;


    public record LeadDeletedDomainEvent : LeadResult, IDomainEvent;

    public class DeleteLeadValidator : AbstractValidator<DeleteLead>
    {
        public DeleteLeadValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteLeadHandler : ICommandHandler<DeleteLead, LeadResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteLeadHandler> _logger;
        private readonly IMapper _mapper;
        private readonly ILeadValidations _validations;
        public DeleteLeadHandler(ApplicationDbContext context, ILogger<DeleteLeadHandler> logger, IMapper mapper, ILeadValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<LeadResult> Handle(DeleteLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteLead), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Models.Lead>().FindAsync(request.Id);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);

            var entry = exist;
            var _event = _mapper.Map<LeadDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<LeadResult>(exist);
        }
    }
}
