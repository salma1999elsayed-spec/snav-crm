// CRM/Role/Features/CreatingRole/V1/CreateRole.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Role.Features.CreatingRole.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record CreateRole(string Name, Guid? ParentRoleId) : ICommand<RoleResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record RoleCreatedDomainEvent(Guid Id, string Name, Guid? ParentRoleId) : IDomainEvent;

public class CreateRoleValidator : AbstractValidator<CreateRole>
{
    public CreateRoleValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
    }
}

public class CreateRoleHandler : ICommandHandler<CreateRole, RoleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateRoleHandler> _logger;
    private readonly IMapper _mapper;
    public CreateRoleHandler(ApplicationDbContext context, ILogger<CreateRoleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<RoleResult> Handle(CreateRole request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateRole), request);
        Guard.Against.Null(request, nameof(request));

        var name = request.Name.Trim();
        var roles = _context.Set<CRM.Models.Role>();
        if (await roles.AnyAsync(r => r.Name.ToLower() == name.ToLower(), cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"A role named \"{name}\" already exists.");
        if (request.ParentRoleId.HasValue && !await roles.AnyAsync(r => r.Id == request.ParentRoleId.Value, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("The role it reports to no longer exists.");

        var newEntity = new CRM.Models.Role(name, request.ParentRoleId) { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<RoleCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<RoleResult>(entry);
    }
}