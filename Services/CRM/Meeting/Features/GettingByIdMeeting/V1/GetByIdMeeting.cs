

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.Meeting.Features.GettingByIdMeeting.V1
    {
        public record GetByIdMeeting(Guid? Id) : IQuery<MeetingResult>;

        public record GetByIdMeetingResult : MeetingResult;

        public class GetByIdMeetingValidator : AbstractValidator<GetByIdMeeting>
        {
            public GetByIdMeetingValidator() 
            {
                RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
            }
        }

        public class GetByIdMeetingHandler : IQueryHandler<GetByIdMeeting, MeetingResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetByIdMeetingHandler> _logger;

            public GetByIdMeetingHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetByIdMeetingHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<MeetingResult> Handle(GetByIdMeeting request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdMeeting), request);

                try
                {
                    // Guard against null request
                    Guard.Against.Null(request, nameof(request));

                    // Validate request ID
                    if (request.Id == Guid.Empty)
                    {
                        throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
                    }

                    // Retrieve the Loaction with specified ID
                    var entry = await _context.Set<Models.Meeting>()
                        .Include(x => x.Contact)
                        .FirstOrDefaultAsync(i => i.Id == request.Id, cancellationToken);

                    // If the entry is not found, throw NotFoundException
                    if (entry == null)
                    {
                        throw new BuildingBlocks.Exceptions.NotFoundException($"Record not found for ID: {request.Id}");
                    }


                    return _mapper.Map<MeetingResult>(entry);
                }
                catch (Exception ex)
                {
                    // Log the error
                    _logger.LogError(ex, "An error occurred while processing GetByIdMeeting request");

                    throw new Exceptions.MeetingAlreadyExistsException($" Meeting Getting by Id Failed.", ex);
                }
            }
        }


    }


    