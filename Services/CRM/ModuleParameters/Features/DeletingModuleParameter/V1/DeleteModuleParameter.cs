using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;

namespace CRM.ModuleParameters.Features.DeletingModuleParameter.V1
{
    public record DeleteModuleParameter(Guid Id) : ICommand<ModuleParameterResult>, IInternalCommand;
    public record ModuleParameterDeletedDomainEvent : ModuleParameterResult, IDomainEvent;
    public class DeleteModuleParameterValidator : AbstractValidator<DeleteModuleParameter>
    {
        public DeleteModuleParameterValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
        }
    }

    public class DeleteModuleParameterHandler : ICommandHandler<DeleteModuleParameter, ModuleParameterResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteModuleParameterHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IModuleParameterValidations _validations;

        public DeleteModuleParameterHandler(ApplicationDbContext context, ILogger<DeleteModuleParameterHandler> logger, IMapper mapper, IModuleParameterValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ModuleParameterResult> Handle(DeleteModuleParameter request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteModuleParameter), request);

            // Guard against null request
            Guard.Against.Null(request, nameof(request));

            var recordFromDb = await _validations.DeleteValidation(request, cancellationToken);          

            // Remove the ModuleParameter from the context
            _context.Remove(recordFromDb);

            // Map the deleted ModuleParameter to ModuleParameterDeletedDomainEvent and add to domain events
            var _event = _mapper.Map<ModuleParameterDeletedDomainEvent>(recordFromDb);
            recordFromDb.AddDomainEvent(_event);

            // Return the deleted ModuleParameter result
            return _mapper.Map<ModuleParameterResult>(recordFromDb);
        }
    }
}
