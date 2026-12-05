

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using CRM.Data;

    namespace CRM.UserManagement.Features.DeletingUserManagement.V1
    {
        public record DeleteUserManagement(Guid Id) : ICommand<UserManagementResult>, IInternalCommand;

        public record UserManagementDeletedDomainEvent : UserManagementResult, IDomainEvent;

        public class DeleteUserManagementValidator : AbstractValidator<DeleteUserManagement>
        {
            public DeleteUserManagementValidator()
            {
                RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

            }
        }

        public class DeleteUserManagementHandler : ICommandHandler<DeleteUserManagement, UserManagementResult>
        {
            private readonly ApplicationDbContext _context;
            private readonly ILogger<DeleteUserManagementHandler> _logger;
            private readonly IMapper _mapper;
            private readonly IUserManagementValidations _validations;
            public DeleteUserManagementHandler(ApplicationDbContext context, ILogger<DeleteUserManagementHandler> logger, IMapper mapper, IUserManagementValidations validations)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
                _validations = validations;
            }
            public async Task<UserManagementResult> Handle(DeleteUserManagement request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteUserManagement), request);
                Guard.Against.Null(request, nameof(request));
                var exist = await _context.Set<Models.UserManagement>().FindAsync(request.Id, cancellationToken);
                if (exist is null)
                {
                    throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with id({request.Id}) !");
                }

                 await _validations.DeleteValidation(request, cancellationToken);

                _context.Remove(exist);
                var entry = exist;
                var _event = _mapper.Map<UserManagementDeletedDomainEvent>(entry);
                entry.AddDomainEvent(_event);
                return _mapper.Map<UserManagementResult>(exist);
            }
        }
    }



    