using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;

using CRM.Data;
using FluentValidation; 

namespace CRM.LeadsState.Features.DeletingLeadState.V1
{
    using CRM.Models;

    public record DeleteLeadState(Guid Id) : ICommand<LeadStateResult>, IInternalCommand;


    public record LeadDeletedStateDomainEvent : LeadStateResult, IDomainEvent;

    public class DeleteLeadStateValidator : AbstractValidator<DeleteLeadState>
    {
        public DeleteLeadStateValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteLeadHandler : ICommandHandler<DeleteLeadState, LeadStateResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteLeadHandler> _logger;
        private readonly IMapper _mapper;
        //private readonly ILeadValidations _validations;
        public DeleteLeadHandler(ApplicationDbContext context, ILogger<DeleteLeadHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadStateResult> Handle(DeleteLeadState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteLeadState), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<LeadState>().FindAsync(request.Id);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);

            var entry = exist;
            var _event = _mapper.Map<LeadDeletedStateDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<LeadStateResult>(exist);
        }
    }
}
