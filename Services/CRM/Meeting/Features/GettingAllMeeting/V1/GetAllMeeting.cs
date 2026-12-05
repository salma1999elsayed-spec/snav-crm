

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.Meeting.Features.GettingAllMeeting.V1
    {
        public record GetAllMeeting(List<string>? Ids, string search = "") : IQuery<GetAllMeetingResult>
        {
            public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
        }

        public record GetAllMeetingResult(List<MeetingResult> Items);

        public class GetAllMeetingValidator : AbstractValidator<GetAllMeeting>
        {
            public GetAllMeetingValidator()
            {
            }
        }

        public class GetAllMeetingHandler : IQueryHandler<GetAllMeeting, GetAllMeetingResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetAllMeetingHandler> _logger;

            public GetAllMeetingHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetAllMeetingHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<GetAllMeetingResult> Handle(GetAllMeeting request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllMeeting), request);
                Guard.Against.Null(request, nameof(request));
                var filters = request.grpcReq?.Filters;

                IQueryable<Models.Meeting> MeetingsObj = _context.Set<Models.Meeting>()
                                .Include(x => x.Contact)
                                .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                    (string.IsNullOrEmpty(request.search) ||
                                    (x.Title != null && x.Title.Contains(request.search)) ||
                                    (x.Description != null && x.Description.Contains(request.search)) 
                                   
                                    ));

                var FiltersObj = (await MeetingsObj
                        .ApplyFilters<Models.Meeting, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                    .ApplyOrdersOrNewest<Models.Meeting, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                    .ToListAsync());

                List<MeetingResult> entries = new List<MeetingResult>();
                try
                {
                    entries = FiltersObj.Select(f => _mapper.Map<MeetingResult>(f)).ToList();

                }
                catch (Exception ex)
                {
                    var df = ex.ToString();
                }
                
                return new GetAllMeetingResult(entries);

            }
        }
    }



    