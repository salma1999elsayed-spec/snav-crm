using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
namespace CRM.LeadType.Features.GettingAllLeadType.V1
{
    using CRM.LeadsState;
    using CRM.Models;
    public record GetAllLeadType(List<string>? Ids, string? search = "") : IQuery<GetAllLeadTypeResult>;
    public record GetAllLeadTypeResult(List<LeadTypesResult> Items);
    public class GetAllLeadTypeValidator : AbstractValidator<GetAllLeadType>
    {
        public GetAllLeadTypeValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllLeadTypeHandler : IQueryHandler<GetAllLeadType, GetAllLeadTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllLeadTypeHandler> _logger;

        public GetAllLeadTypeHandler(ApplicationDbContext context, ILogger<GetAllLeadTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllLeadTypeResult> Handle(GetAllLeadType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllLeadType), request);
            Guard.Against.Null(request, nameof(request));
            IQueryable<LeadType> query = _context.Set<LeadType>();

            if (request.Ids != null && request.Ids.Any())
            {
                // Filter by the provided list of IDs
                query = query.Where(l => request.Ids.Contains(l.Id.ToString()));
            }

            var entries = await query.ToListAsync();
            var leadTypeResults = entries.Select(f => _mapper.Map<LeadTypesResult>(f)).ToList();

            ///var entries = (await _context.Set<LeadType>().ToListAsync()).Select(f => _mapper.Map<LeadTypesResult>(f)).ToList();

            return new GetAllLeadTypeResult(leadTypeResults);
        }
    }
}
