

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.DeletingOpportunityState.V1
    {
        public record DeleteOpportunityState(Guid Id) : ICommand<OpportunityStateResult>, IInternalCommand;

        public record OpportunityStateDeletedDomainEvent : OpportunityStateResult, IDomainEvent;

        public class DeleteOpportunityStateValidator : AbstractValidator<DeleteOpportunityState>
        {
            public DeleteOpportunityStateValidator()
            {
                RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

            }
        }

        public class DeleteOpportunityStateHandler : ICommandHandler<DeleteOpportunityState, OpportunityStateResult>
        {
            private readonly ApplicationDbContext _context;
            private readonly ILogger<DeleteOpportunityStateHandler> _logger;
            private readonly IMapper _mapper;
            public DeleteOpportunityStateHandler(ApplicationDbContext context, ILogger<DeleteOpportunityStateHandler> logger, IMapper mapper)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
            }
            public async Task<OpportunityStateResult> Handle(DeleteOpportunityState request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteOpportunityState), request);
                Guard.Against.Null(request, nameof(request));
                var exist = await _context.Set<Models.OpportunityState>().FindAsync(request.Id, cancellationToken);
                if (exist is null)
                {
                    throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with id({request.Id}) !");
                }

                _context.Remove(exist);
                var entry = exist;
                var _event = _mapper.Map<OpportunityStateDeletedDomainEvent>(entry);
                entry.AddDomainEvent(_event);
                return _mapper.Map<OpportunityStateResult>(exist);
            }
        }
    }



    