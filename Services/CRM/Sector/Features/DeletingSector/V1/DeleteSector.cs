using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Sector;
using CRM.Sector.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Sectors.Features.DeletingSector.V1
{
    using CRM.Models;

    public record DeleteSector(Guid Id) : ICommand<SectorResult>, IInternalCommand;


    public record SectorDeletedDomainEvent : SectorResult, IDomainEvent;

    public class DeleteSectorValidator : AbstractValidator<DeleteSector>
    {
        public DeleteSectorValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteSectorHandler : ICommandHandler<DeleteSector, SectorResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteSectorHandler> _logger;
        private readonly IMapper _mapper;
        private readonly ISectorValidations _validations;
        public DeleteSectorHandler(ApplicationDbContext context, ILogger<DeleteSectorHandler> logger, IMapper mapper, ISectorValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<SectorResult> Handle(DeleteSector request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteSector), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Sector>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<SectorDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<SectorResult>(exist);
        }
    }
}
