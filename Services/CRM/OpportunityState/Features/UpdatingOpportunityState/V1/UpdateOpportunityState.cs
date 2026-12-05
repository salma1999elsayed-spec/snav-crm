

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.OpportunityState.Models;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.UpdatingOpportunityState.V1;

    public record UpdateOpportunityState(
        Guid Id,
        string? Name
    
    ) : ICommand<OpportunityStateResult>, IInternalCommand;


    public record OpportunityStateUpdatedDomainEvent : OpportunityStateResult, IDomainEvent;

    public class UpdateOpportunityStateValidator : AbstractValidator<UpdateOpportunityState>
    {
        public UpdateOpportunityStateValidator()
        {
        
        }
    }


    public class UpdateOpportunityStateHandler : ICommandHandler<UpdateOpportunityState, OpportunityStateResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<UpdateOpportunityStateHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IOpportunityStateValidations _validations;

        public UpdateOpportunityStateHandler(ApplicationDbContext context, ILogger<UpdateOpportunityStateHandler> logger, IMapper mapper, IOpportunityStateValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<OpportunityStateResult> Handle(UpdateOpportunityState request, CancellationToken cancellationToken)
        {
            Guard.Against.Null(request, nameof(request));

            _logger.LogInformation("Handling {Command} with Request {Request}", nameof(UpdateOpportunityState), request);

            var existingOpportunityState = await _context.Set<Models.OpportunityState>().FindAsync(new object[] { request.Id }, cancellationToken);
            if (existingOpportunityState == null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            
            await _validations.UpdateValidation(request, cancellationToken);

            existingOpportunityState.Name = !string.IsNullOrEmpty(request.Name) ? request.Name : existingOpportunityState.Name;
            
        

            // Track changes to save
            _context.Entry(existingOpportunityState).State = EntityState.Modified;

            var OpportunityStateUpdatedEvent = _mapper.Map<OpportunityStateUpdatedDomainEvent>(existingOpportunityState);
            existingOpportunityState.AddDomainEvent(OpportunityStateUpdatedEvent);

            
            return _mapper.Map<OpportunityStateResult>(existingOpportunityState);
        }
    }



    