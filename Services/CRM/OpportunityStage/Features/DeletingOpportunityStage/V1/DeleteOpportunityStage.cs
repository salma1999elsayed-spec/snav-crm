using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.OpportunityStage;
using CRM.OpportunityStage.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.OpportunityStages.Features.DeletingOpportunityStage.V1
{
    using CRM.Models;

    public record DeleteOpportunityStage(Guid Id) : ICommand<OpportunityStageResult>, IInternalCommand;


    public record OpportunityStageDeletedDomainEvent : OpportunityStageResult, IDomainEvent;

    public class DeleteOpportunityStageValidator : AbstractValidator<DeleteOpportunityStage>
    {
        public DeleteOpportunityStageValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteOpportunityStageHandler : ICommandHandler<DeleteOpportunityStage, OpportunityStageResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteOpportunityStageHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IOpportunityStageValidations _validations;
        public DeleteOpportunityStageHandler(ApplicationDbContext context, ILogger<DeleteOpportunityStageHandler> logger, IMapper mapper, IOpportunityStageValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<OpportunityStageResult> Handle(DeleteOpportunityStage request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteOpportunityStage), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<OpportunityStage>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<OpportunityStageDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<OpportunityStageResult>(exist);
        }
    }
}
