using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadsSource.Features.GettingByIdLeadSource.V1
{
    using CRM.Models;
    public record GetByIdLeadSource(Guid ?Id) : IQuery<LeadSourceResult>;
    public class GetByIdLeadSourceValidator : AbstractValidator<GetByIdLeadSource>
    {
        public GetByIdLeadSourceValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdLeadSourceHandler : IQueryHandler<GetByIdLeadSource, LeadSourceResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdLeadSourceHandler> _logger;

        public GetByIdLeadSourceHandler(ApplicationDbContext context, ILogger<GetByIdLeadSourceHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadSourceResult> Handle(GetByIdLeadSource request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdLeadSource), request);
            Guard.Against.Null(request, nameof(request));
            var entry = await _context.Set<LeadSource>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<LeadSourceResult>(entry);
        }
    }
}
