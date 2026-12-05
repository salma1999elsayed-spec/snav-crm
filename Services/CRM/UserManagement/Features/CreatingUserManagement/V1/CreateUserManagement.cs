

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.UserManagement.Features.CreatingUserManagement.V1;
public record CreateUserManagement(
    string? UserId,
    string? ManagerUserId,
    string? DepartmentId,
    Guid? RoleId = null

    ) : ICommand<UserManagementResult>, IInternalCommand
{
    public Guid Id { get; init; } = UserId!.String_To_guid();
}

public record UserManagementCreatedDomainEvent : UserManagementResult, IDomainEvent;

public class CreateUserManagementValidator : AbstractValidator<CreateUserManagement>
{
    public CreateUserManagementValidator()
    {
        RuleFor(x => x.UserId).NotEmpty().WithMessage("UserId is Required");
        //RuleFor(x => x.ManagerUserId).NotEmpty().WithMessage("ManagerUserId is Required");
        RuleFor(x => x.DepartmentId).NotEmpty().WithMessage("DepartmentId is Required");
    }
}

public class CreateUserManagementHandler : ICommandHandler<CreateUserManagement, UserManagementResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateUserManagementHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IUserManagementValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public CreateUserManagementHandler(ApplicationDbContext context, ILogger<CreateUserManagementHandler> logger, IMapper mapper,
        IUserManagementValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UserManagementResult> Handle(CreateUserManagement request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateUserManagement), request);
        Guard.Against.Null(request, nameof(request));
        try
        {
            // Check if the UserManagement with the provided Id already exists
            var exist = await _context.Set<Models.UserManagement>().FindAsync(request.Id, cancellationToken);
            if (exist is not null)
            {
                throw new Exceptions.UserManagementAlreadyExistsException($" UserManagementrecord with ID {request.Id} already exists.");
            }

            // Validate the request data before adding
            await _validations.AddValidation(request, cancellationToken);

            var data = _mapper.Map<Models.UserManagement>(request);

            data.LastModified = DateTime.UtcNow;
            data.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
            data.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
            data.Id = request.Id;

            var entry = _context.Add(data);
            await _context.SaveChangesAsync(cancellationToken);

            var _event = _mapper.Map<UserManagementCreatedDomainEvent>(data);
            data.AddDomainEvent(_event);

            return _mapper.Map<UserManagementResult>(data);


        }
        catch (Exceptions.UserManagementAlreadyExistsException ex)
        {
            // Log or handle the exception indicating the UserManagement already exists
            _logger.LogError(ex, " UserManagement already exists: {Message}", ex.Message);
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
            _logger.LogError(ex, "An unexpected error occurred while processing Add UserManagementrequest");
            throw new Exceptions.UserManagementAlreadyExistsException("Error in Creating a new UserManagement ", ex); // Rethrow the exception to let the caller handle it
        }
    }
}



