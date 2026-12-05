

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Department.Models;
    using CRM.Data;

    namespace CRM.Department.Features.UpdatingDepartment.V1;

    public record UpdateDepartment(
        Guid Id,
        string? Name,
        Guid? ManagerUserId




    ) : ICommand<DepartmentResult>, IInternalCommand;


    public record DepartmentUpdatedDomainEvent : DepartmentResult, IDomainEvent;

    public class UpdateDepartmentValidator : AbstractValidator<UpdateDepartment>
    {
        public UpdateDepartmentValidator()
        {
        
        }
    }


    public class UpdateDepartmentHandler : ICommandHandler<UpdateDepartment, DepartmentResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<UpdateDepartmentHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IDepartmentValidations _validations;

        public UpdateDepartmentHandler(ApplicationDbContext context, ILogger<UpdateDepartmentHandler> logger, IMapper mapper, IDepartmentValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<DepartmentResult> Handle(UpdateDepartment request, CancellationToken cancellationToken)
        {
            Guard.Against.Null(request, nameof(request));

            _logger.LogInformation("Handling {Command} with Request {Request}", nameof(UpdateDepartment), request);

            var existingDepartment = await _context.Set<Models.Department>().FindAsync(new object[] { request.Id }, cancellationToken);
            if (existingDepartment == null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            
            await _validations.UpdateValidation(request, cancellationToken);

            existingDepartment.Name = !string.IsNullOrEmpty(request.Name) ? request.Name : existingDepartment.Name;
            existingDepartment.ManagerUserId = request.ManagerUserId != Guid.Empty ? request.ManagerUserId : existingDepartment.ManagerUserId;
            
        

            // Track changes to save
            _context.Entry(existingDepartment).State = EntityState.Modified;

            var DepartmentUpdatedEvent = _mapper.Map<DepartmentUpdatedDomainEvent>(existingDepartment);
            existingDepartment.AddDomainEvent(DepartmentUpdatedEvent);

            
            return _mapper.Map<DepartmentResult>(existingDepartment);
        }
    }



    