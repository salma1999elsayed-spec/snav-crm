using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
namespace CRM.LeadState.Features.GettingAllLeadState.V1
{
    using CRM.LeadsSource;
    using CRM.LeadsState;
    using CRM.Models;
    public record GetAllLeadState(List<string>? Ids, string? search = "") : IQuery<GetAllLeadStateResult>;
    public record GetAllLeadStateResult(List<LeadStateResult> Items);
    public class GetAllLeadStateValidator : AbstractValidator<GetAllLeadState>
    {
        public GetAllLeadStateValidator()
        {
        }
    }
    public class GetAllLeadStateHandler : IQueryHandler<GetAllLeadState, GetAllLeadStateResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllLeadStateHandler> _logger;

        public GetAllLeadStateHandler(ApplicationDbContext context, ILogger<GetAllLeadStateHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllLeadStateResult> Handle(GetAllLeadState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllLeadState), request);
            Guard.Against.Null(request, nameof(request));
            IQueryable<LeadState> query = _context.Set<LeadState>();

            if (request.Ids != null && request.Ids.Any())
            {
                // Filter by the provided list of IDs
                query = query.Where(l => request.Ids.Contains(l.Id.ToString()));
            }

            var entries = await query.ToListAsync();
            var leadStateResults = entries.Select(f => _mapper.Map<LeadStateResult>(f)).ToList();

            //var entries = (await _context.Set<LeadState>().ToListAsync()).Select(f => _mapper.Map<LeadStateResult>(f)).ToList();
            return new GetAllLeadStateResult(leadStateResults);
        }
    }
}
