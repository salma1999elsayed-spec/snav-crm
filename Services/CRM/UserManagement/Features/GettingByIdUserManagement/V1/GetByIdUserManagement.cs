

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.UserManagement.Features.GettingByIdUserManagement.V1
    {
        public record GetByIdUserManagement(Guid? Id) : IQuery<UserManagementResult>;

        public record GetByIdUserManagementResult : UserManagementResult;

        public class GetByIdUserManagementValidator : AbstractValidator<GetByIdUserManagement>
        {
            public GetByIdUserManagementValidator() 
            {
                RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
            }
        }

        public class GetByIdUserManagementHandler : IQueryHandler<GetByIdUserManagement, UserManagementResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetByIdUserManagementHandler> _logger;

            public GetByIdUserManagementHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetByIdUserManagementHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<UserManagementResult> Handle(GetByIdUserManagement request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdUserManagement), request);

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
                    var entry = await _context.Set<Models.UserManagement>()
                        .FirstOrDefaultAsync(i => i.Id == request.Id, cancellationToken);

                    // If the entry is not found, throw NotFoundException
                    if (entry == null)
                    {
                        throw new BuildingBlocks.Exceptions.NotFoundException($"Record not found for ID: {request.Id}");
                    }


                    return _mapper.Map<UserManagementResult>(entry);
                }
                catch (Exception ex)
                {
                    // Log the error
                    _logger.LogError(ex, "An error occurred while processing GetByIdUserManagement request");

                    throw new Exceptions.UserManagementAlreadyExistsException($" UserManagement Getting by Id Failed.", ex);
                }
            }
        }


    }


    