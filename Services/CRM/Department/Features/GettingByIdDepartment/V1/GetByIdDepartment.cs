

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.Department.Features.GettingByIdDepartment.V1
    {
        public record GetByIdDepartment(Guid? Id) : IQuery<DepartmentResult>;

        public record GetByIdDepartmentResult : DepartmentResult;

        public class GetByIdDepartmentValidator : AbstractValidator<GetByIdDepartment>
        {
            public GetByIdDepartmentValidator() 
            {
                RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
            }
        }

        public class GetByIdDepartmentHandler : IQueryHandler<GetByIdDepartment, DepartmentResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetByIdDepartmentHandler> _logger;

            public GetByIdDepartmentHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetByIdDepartmentHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<DepartmentResult> Handle(GetByIdDepartment request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdDepartment), request);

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
                    var entry = await _context.Set<Models.Department>()
                        .FirstOrDefaultAsync(i => i.Id == request.Id, cancellationToken);

                    // If the entry is not found, throw NotFoundException
                    if (entry == null)
                    {
                        throw new BuildingBlocks.Exceptions.NotFoundException($"Record not found for ID: {request.Id}");
                    }


                    return _mapper.Map<DepartmentResult>(entry);
                }
                catch (Exception ex)
                {
                    // Log the error
                    _logger.LogError(ex, "An error occurred while processing GetByIdDepartment request");

                    throw new Exceptions.DepartmentAlreadyExistsException($" Department Getting by Id Failed.", ex);
                }
            }
        }


    }


    