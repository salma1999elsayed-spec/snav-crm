

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.Department.Features.CreatingDepartment.V1;
    public record CreateDepartment(
        string? Name,
        string? ManagerUserId

        ) : ICommand<DepartmentResult>, IInternalCommand
    {
        public Guid Id { get; init; } = Guid.NewGuid();
    }

    public record DepartmentCreatedDomainEvent : DepartmentResult, IDomainEvent;

    public class CreateDepartmentValidator : AbstractValidator<CreateDepartment>
    {
        public CreateDepartmentValidator()
        {
            RuleFor(x => x.Name).NotEmpty().WithMessage("Name is Required");
        }
    }

    public class CreateDepartmentHandler : ICommandHandler<CreateDepartment, DepartmentResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<CreateDepartmentHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IDepartmentValidations _validations;
        private readonly ICurrentTenantAndUserProvider _userProvider;

        public CreateDepartmentHandler(ApplicationDbContext context, ILogger<CreateDepartmentHandler> logger, IMapper mapper, 
            IDepartmentValidations validations, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
            _userProvider = userProvider;
        }

        public async Task<DepartmentResult> Handle(CreateDepartment request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateDepartment), request);
            Guard.Against.Null(request, nameof(request));
            try
            {
                // Check if the Department with the provided Id already exists
                var exist = await _context.Set<Models.Department>().FindAsync(request.Id, cancellationToken);
                if (exist is not null)
                {
                    throw new Exceptions.DepartmentAlreadyExistsException($" Departmentrecord with ID {request.Id} already exists.");
                }

                // Validate the request data before adding
                await _validations.AddValidation(request, cancellationToken);

                var data = _mapper.Map<Models.Department>(request);

                data.LastModified = DateTime.UtcNow;
                data.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
                data.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

                var entry = _context.Add(data);
                await _context.SaveChangesAsync(cancellationToken);

                var _event = _mapper.Map<DepartmentCreatedDomainEvent>(data);
                data.AddDomainEvent(_event);

                return _mapper.Map<DepartmentResult>(data);
                

            }
            catch (Exceptions.DepartmentAlreadyExistsException ex)
            {
                // Log or handle the exception indicating the Department already exists
                _logger.LogError(ex, " Department already exists: {Message}", ex.Message);
                throw; // Rethrow the exception to let the caller handle it
            }
            catch (ValidationException ex)
            {
                // Log or handle the validation exception
                _logger.LogError(ex, "Validation exception occurred: {Message}", ex.Message);
                throw; // Rethrow the exception to let the caller handle it
            }
            catch (DbUpdateException ex)
            {
                // Log or handle any other unexpected exception
                _logger.LogError(ex, "An unexpected error occurred while processing Add Departmentrequest");
                throw new Exceptions.DepartmentAlreadyExistsException("Error in Creating a new Department ", ex); // Rethrow the exception to let the caller handle it
            }
        }
    }



    