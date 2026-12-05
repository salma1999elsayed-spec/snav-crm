

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.SendEmail.Features.GettingByIdSendEmail.V1
    {
        public record GetByIdSendEmail(Guid? Id) : IQuery<SendEmailResult>;

        public record GetByIdSendEmailResult : SendEmailResult;

        public class GetByIdSendEmailValidator : AbstractValidator<GetByIdSendEmail>
        {
            public GetByIdSendEmailValidator() 
            {
                RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
            }
        }

        public class GetByIdSendEmailHandler : IQueryHandler<GetByIdSendEmail, SendEmailResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetByIdSendEmailHandler> _logger;

            public GetByIdSendEmailHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetByIdSendEmailHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<SendEmailResult> Handle(GetByIdSendEmail request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdSendEmail), request);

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
                    var entry = await _context.Set<Models.SendEmail>()
                        .FirstOrDefaultAsync(i => i.Id == request.Id, cancellationToken);

                    // If the entry is not found, throw NotFoundException
                    if (entry == null)
                    {
                        throw new BuildingBlocks.Exceptions.NotFoundException($"Record not found for ID: {request.Id}");
                    }


                    return _mapper.Map<SendEmailResult>(entry);
                }
                catch (Exception ex)
                {
                    // Log the error
                    _logger.LogError(ex, "An error occurred while processing GetByIdSendEmail request");

                    throw new Exceptions.SendEmailAlreadyExistsException($" SendEmail Getting by Id Failed.", ex);
                }
            }
        }


    }


    