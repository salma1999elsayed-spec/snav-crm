

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using CRM.Data;

    namespace CRM.Department.Features.DeletingDepartment.V1
    {
        public record DeleteDepartment(Guid Id) : ICommand<DepartmentResult>, IInternalCommand;

        public record DepartmentDeletedDomainEvent : DepartmentResult, IDomainEvent;

        public class DeleteDepartmentValidator : AbstractValidator<DeleteDepartment>
        {
            public DeleteDepartmentValidator()
            {
                RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

            }
        }

        public class DeleteDepartmentHandler : ICommandHandler<DeleteDepartment, DepartmentResult>
        {
            private readonly ApplicationDbContext _context;
            private readonly ILogger<DeleteDepartmentHandler> _logger;
            private readonly IMapper _mapper;
            private readonly IDepartmentValidations _validations;
            public DeleteDepartmentHandler(ApplicationDbContext context, ILogger<DeleteDepartmentHandler> logger, IMapper mapper, IDepartmentValidations validations)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
                _validations = validations;
            }
            public async Task<DepartmentResult> Handle(DeleteDepartment request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteDepartment), request);
                Guard.Against.Null(request, nameof(request));
                var exist = await _context.Set<Models.Department>().FindAsync(request.Id, cancellationToken);
                if (exist is null)
                {
                    throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with id({request.Id}) !");
                }

                 await _validations.DeleteValidation(request, cancellationToken);

                _context.Remove(exist);
                var entry = exist;
                var _event = _mapper.Map<DepartmentDeletedDomainEvent>(entry);
                entry.AddDomainEvent(_event);
                return _mapper.Map<DepartmentResult>(exist);
            }
        }
    }



    