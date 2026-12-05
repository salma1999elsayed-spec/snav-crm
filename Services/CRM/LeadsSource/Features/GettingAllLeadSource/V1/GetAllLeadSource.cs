using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
namespace CRM.LeadsSource.Features.GettingAllLeadSource.V1
{
    using CRM.Models;
    public record GetAllLeadSource(List<string>? Ids, string search = "") : IQuery<GetAllLeadSourceResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }

    };
   
    public record GetAllLeadSourceResult(List<LeadSourceResult> Items);
    public class GetAllLeadSourceValidator : AbstractValidator<GetAllLeadSource>
    {
        public GetAllLeadSourceValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllLeadSourceHandler : IQueryHandler<GetAllLeadSource, GetAllLeadSourceResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllLeadSourceHandler> _logger;

        public GetAllLeadSourceHandler(ApplicationDbContext context, ILogger<GetAllLeadSourceHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllLeadSourceResult> Handle(GetAllLeadSource request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllLeadSource), request);
            Guard.Against.Null(request, nameof(request));

            IQueryable<LeadSource> query = _context.Set<LeadSource>();

            if (request.Ids != null && request.Ids.Any())
            {
                // Filter by the provided list of IDs
                query = query.Where(l => request.Ids.Contains(l.Id.ToString()));
            }

            var entries = await query.ToListAsync();
            var leadSourceResults = entries.Select(f => _mapper.Map<LeadSourceResult>(f)).ToList();

            // var entries = (await _context.Set<LeadSource>().ToListAsync()).Select(f => _mapper.Map<LeadStateResult>(f)).ToList();

            return new GetAllLeadSourceResult(leadSourceResults);
        }
    }
}
