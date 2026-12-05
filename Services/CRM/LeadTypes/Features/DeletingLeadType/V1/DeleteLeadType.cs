using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;

using CRM.Data;
using FluentValidation; 

namespace CRM.LeadsType.Features.GettingPageLeadType.V1
{
    using CRM.LeadType;
    using CRM.Models;

    public record DeleteLeadType(Guid Id) : ICommand<LeadTypesResult>, IInternalCommand;


    public record LeadDeletedTypeDomainEvent : LeadTypesResult, IDomainEvent;

    public class DeleteLeadTypeValidator : AbstractValidator<DeleteLeadType>
    {
        public DeleteLeadTypeValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteLeadTypeHandler : ICommandHandler<DeleteLeadType, LeadTypesResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteLeadTypeHandler> _logger;
        private readonly IMapper _mapper;
        //private readonly ILeadValidations _validations;
        public DeleteLeadTypeHandler(ApplicationDbContext context, ILogger<DeleteLeadTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadTypesResult> Handle(DeleteLeadType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteLeadType), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Models.LeadType>().FindAsync(request.Id);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);

            var entry = exist;
            var _event = _mapper.Map<LeadDeletedTypeDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<LeadTypesResult>(exist);
        }
    }
}
