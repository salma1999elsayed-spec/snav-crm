using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.ActivityEmployeeAttendee.Features.GettingAllActivityEmployeeAttendee.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllActivityEmployeeAttendee(List<string>? Ids, string search = "") : IQuery<GetAllActivityEmployeeAttendeeResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllActivityEmployeeAttendeeResult(List<ActivityEmployeeAttendeeResult> Items);


 
    public class GetAllActivityEmployeeAttendeeValidator : AbstractValidator<GetAllActivityEmployeeAttendee>
    {
        public GetAllActivityEmployeeAttendeeValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllActivityEmployeeAttendeeHandler : IQueryHandler<GetAllActivityEmployeeAttendee, GetAllActivityEmployeeAttendeeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityEmployeeAttendeeHandler> _logger;

        public GetAllActivityEmployeeAttendeeHandler(ApplicationDbContext context, ILogger<GetAllActivityEmployeeAttendeeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllActivityEmployeeAttendeeResult> Handle(GetAllActivityEmployeeAttendee request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivityEmployeeAttendee), request);
            Guard.Against.Null(request, nameof(request));
            List<ActivityEmployeeAttendee> ActivityEmployeeAttendees = new List<ActivityEmployeeAttendee>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<ActivityEmployeeAttendee> ActivityEmployeeAttendees1 = _context.Set<ActivityEmployeeAttendee>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.ActivityId.ToString() == request.search));


            var dfsdfsdfd = (await ActivityEmployeeAttendees1
                    .ApplyFilters<ActivityEmployeeAttendee, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<ActivityEmployeeAttendee, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ActivityEmployeeAttendeeResult> entries =new List<ActivityEmployeeAttendeeResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ActivityEmployeeAttendeeResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = ActivityEmployeeAttendees.Select(f => _mapper.Map<ActivityEmployeeAttendeeItemDto>(f)).ToList();

            return new GetAllActivityEmployeeAttendeeResult(entries);
        }
    }
}
