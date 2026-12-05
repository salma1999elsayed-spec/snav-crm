using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Activity.Features.GettingAllActivity.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllActivity(List<string>? Ids, string search = "", Guid? LeadId = null) : IQuery<GetAllActivityResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllActivityResult(List<ActivityResult> Items);


 
    public class GetAllActivityValidator : AbstractValidator<GetAllActivity>
    {
        public GetAllActivityValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllActivityHandler : IQueryHandler<GetAllActivity, GetAllActivityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityHandler> _logger;

        public GetAllActivityHandler(ApplicationDbContext context, ILogger<GetAllActivityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllActivityResult> Handle(GetAllActivity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivity), request);
            Guard.Against.Null(request, nameof(request));
            List<Activity> Activitys = new List<Activity>();

            var filters = request.grpcReq?.Filters;

            IQueryable<Activity> Activitys1 = _context.Set<Activity>().Include(t => t.Account).Include(t => t.ActivityPriority).Include(t => t.ActivityState).Include(t => t.ActivityType)
                                          .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                              (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));

            if (request.LeadId.HasValue)
            {
                var attendeeActivityIds = await _context.Set<ActivityLeadAttendee>()
                    .Where(a => a.LeadId == request.LeadId.Value)
                    .Select(a => a.ActivityId)
                    .ToListAsync(cancellationToken);
                Activitys1 = Activitys1.Where(x => attendeeActivityIds.Contains(x.Id));
            }

            var dfsdfsdfd = (await Activitys1
                    .ApplyFilters<Activity, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrdersOrNewest<Activity, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ActivityResult> entries =new List<ActivityResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ActivityResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = Activitys.Select(f => _mapper.Map<ActivityItemDto>(f)).ToList();

            return new GetAllActivityResult(entries);
        }
    }
}
