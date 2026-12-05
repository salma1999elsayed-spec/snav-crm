using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Opportunity;
using CRM.Opportunity.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Opportunitys.Features.DeletingOpportunity.V1
{
    using CRM.Models;

    public record DeleteOpportunity(Guid Id) : ICommand<OpportunityResult>, IInternalCommand;


    public record OpportunityDeletedDomainEvent : OpportunityResult, IDomainEvent;

    public class DeleteOpportunityValidator : AbstractValidator<DeleteOpportunity>
    {
        public DeleteOpportunityValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteOpportunityHandler : ICommandHandler<DeleteOpportunity, OpportunityResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteOpportunityHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IOpportunityValidations _validations;
        public DeleteOpportunityHandler(ApplicationDbContext context, ILogger<DeleteOpportunityHandler> logger, IMapper mapper, IOpportunityValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<OpportunityResult> Handle(DeleteOpportunity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteOpportunity), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<OpportunityDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<OpportunityResult>(exist);
        }
    }
}
