using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Sector.Features.GettingByIdSector.V1
{
    using CRM.Models;
    public record GetByIdSector(Guid Id) : IQuery<SectorResult>;
    public record GetByIdSectorResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdSectorValidator : AbstractValidator<GetByIdSector>
    {
        public GetByIdSectorValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdSectorHandler : IQueryHandler<GetByIdSector, SectorResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdSectorHandler> _logger;

        public GetByIdSectorHandler(ApplicationDbContext context, ILogger<GetByIdSectorHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<SectorResult> Handle(GetByIdSector request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdSector), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<Sector>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<SectorResult>(entry);
        }
    }
}
