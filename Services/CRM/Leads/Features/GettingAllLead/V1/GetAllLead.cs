using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using System.Linq;
using CRM.Models;

namespace CRM.Leads.Features.GettingAllLead.V1
{
    public record GetAllLead(List<string>? Ids, string search = "") : IQuery<GetAllLeadResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    };
    public record GetAllLeadResult(List<LeadResult> Items);
    public class GetAllLeadValidator : AbstractValidator<GetAllLead>
    {
        public GetAllLeadValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }

    public class GetAllLeadHandler : IQueryHandler<GetAllLead, GetAllLeadResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllLeadHandler> _logger;

        public GetAllLeadHandler(ApplicationDbContext context, ILogger<GetAllLeadHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;

        }

        public async Task<GetAllLeadResult> Handle(GetAllLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllLead), request);
            Guard.Against.Null(request, nameof(request));

            IQueryable<Lead> query = _context.Set<Lead>()
                .Include(l => l.Account)
                .Include(l => l.LeadState)
                .Include(l => l.LeadSource)
                .Include(l => l.LeadType);

            if (request.Ids != null && request.Ids.Any())
            {
                // Filter by the provided list of IDs
                query = query.Where(l => request.Ids.Contains(l.Id.ToString()));
            }

            var entries = await query.ToListAsync();
            var leadResults = entries.Select(f => _mapper.Map<LeadResult>(f)).ToList();

            return new GetAllLeadResult(leadResults);
        }

    }
}
