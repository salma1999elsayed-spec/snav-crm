using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadType.Features.GettingByIdLeadType.V1
{
    using CRM.Models;
    public record GetByIdLeadType(Guid Id) : IQuery<LeadTypesResult>;
    public class GetByIdLeadTypeValidator : AbstractValidator<GetByIdLeadType>
    {
        public GetByIdLeadTypeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdLeadTypeHandler : IQueryHandler<GetByIdLeadType, LeadTypesResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdLeadTypeHandler> _logger;

        public GetByIdLeadTypeHandler(ApplicationDbContext context, ILogger<GetByIdLeadTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadTypesResult> Handle(GetByIdLeadType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdLeadType), request);
            Guard.Against.Null(request, nameof(request));
            var entry = await _context.Set<LeadType>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<LeadTypesResult>(entry);
        }
    }
}
