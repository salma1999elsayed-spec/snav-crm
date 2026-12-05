using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;

using CRM.Data;
using FluentValidation; 

namespace CRM.LeadsSource.Features.DeletingLeadSource.V1
{
    using CRM.Models;

    public record DeleteLeadSource(Guid Id) : ICommand<LeadSourceResult>, IInternalCommand;


    public record LeadSourceDeletedDomainEvent : LeadSourceResult, IDomainEvent;

    public class DeleteLeadValidator : AbstractValidator<DeleteLeadSource>
    {
        public DeleteLeadValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteLeadSourceHandler : ICommandHandler<DeleteLeadSource, LeadSourceResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteLeadSourceHandler> _logger;
        private readonly IMapper _mapper;
        public DeleteLeadSourceHandler(ApplicationDbContext context, ILogger<DeleteLeadSourceHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadSourceResult> Handle(DeleteLeadSource request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteLeadSource), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<LeadSource>().FindAsync(request.Id);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);

            var entry = exist;
            var _event = _mapper.Map<LeadSourceDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<LeadSourceResult>(exist);
        }
    }
}
