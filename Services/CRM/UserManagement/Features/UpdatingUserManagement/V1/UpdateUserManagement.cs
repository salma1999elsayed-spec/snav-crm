using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.UserManagement.Models;
using CRM.Data;
namespace CRM.UserManagement.Features.UpdatingUserManagement.V1;
public record UpdateUserManagement(
    Guid Id,
    string? UserId,
    string? ManagerUserId,
    Guid? DepartmentId,
    Guid? RoleId = null,
    // RoleId null keeps the current role; this clears it.
    bool ClearRole = false
) : ICommand<UserManagementResult>, IInternalCommand;
public record UserManagementUpdatedDomainEvent : UserManagementResult, IDomainEvent;
public class UpdateUserManagementValidator : AbstractValidator<UpdateUserManagement>
{
    public UpdateUserManagementValidator()
    {
    }
}
public class UpdateUserManagementHandler : ICommandHandler<UpdateUserManagement, UserManagementResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateUserManagementHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IUserManagementValidations _validations;
    public UpdateUserManagementHandler(ApplicationDbContext context, ILogger<UpdateUserManagementHandler> logger, IMapper mapper, IUserManagementValidations validations)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
    }
    public async Task<UserManagementResult> Handle(UpdateUserManagement request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        _logger.LogInformation("Handling {Command} with Request {Request}", nameof(UpdateUserManagement), request);
        var existingUserManagement = await _context.Set<Models.UserManagement>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (existingUserManagement == null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        await _validations.UpdateValidation(request, cancellationToken);
        existingUserManagement.UserId = !string.IsNullOrEmpty(request.UserId) ? request.UserId : existingUserManagement.UserId;
        existingUserManagement.Id = existingUserManagement.UserId.String_To_guid();
        existingUserManagement.ManagerUserId = !string.IsNullOrEmpty(request.ManagerUserId) ? request.ManagerUserId : existingUserManagement.ManagerUserId;
        existingUserManagement.DepartmentId = request.DepartmentId != Guid.Empty ? request.DepartmentId : existingUserManagement.DepartmentId;
        if (request.RoleId.HasValue && !await _context.Set<CRM.Models.Role>().AnyAsync(r => r.Id == request.RoleId.Value, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("That role no longer exists.");
        existingUserManagement.RoleId = request.ClearRole ? null : request.RoleId ?? existingUserManagement.RoleId;
        // Track changes to save
        _context.Entry(existingUserManagement).State = EntityState.Modified;
        var UserManagementUpdatedEvent = _mapper.Map<UserManagementUpdatedDomainEvent>(existingUserManagement);
        existingUserManagement.AddDomainEvent(UserManagementUpdatedEvent);
        return _mapper.Map<UserManagementResult>(existingUserManagement);
    }
}