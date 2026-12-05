

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.CreatingOpportunityState.V1;
    public record CreateOpportunityState(
        string? Name
        ) : ICommand<OpportunityStateResult>, IInternalCommand
    {
        public Guid Id { get; init; } = Guid.NewGuid();
    }

    public record OpportunityStateCreatedDomainEvent : OpportunityStateResult, IDomainEvent;

    public class CreateOpportunityStateValidator : AbstractValidator<CreateOpportunityState>
    {
        public CreateOpportunityStateValidator()
        {
            RuleFor(x => x.Name).NotEmpty().WithMessage("Name is Required");
        }
    }

    public class CreateOpportunityStateHandler : ICommandHandler<CreateOpportunityState, OpportunityStateResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<CreateOpportunityStateHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IOpportunityStateValidations _validations;
        private readonly ICurrentTenantAndUserProvider _userProvider;

        public CreateOpportunityStateHandler(ApplicationDbContext context, ILogger<CreateOpportunityStateHandler> logger, IMapper mapper, 
            IOpportunityStateValidations validations, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
            _userProvider = userProvider;
        }

        public async Task<OpportunityStateResult> Handle(CreateOpportunityState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunityState), request);
            Guard.Against.Null(request, nameof(request));
            try
            {
                // Check if the OpportunityState with the provided Id already exists
                var exist = await _context.Set<Models.OpportunityState>().FindAsync(request.Id, cancellationToken);
                if (exist is not null)
                {
                    throw new Exceptions.OpportunityStateAlreadyExistsException($" OpportunityStaterecord with ID {request.Id} already exists.");
                }

                // Validate the request data before adding
                await _validations.AddValidation(request, cancellationToken);

                var data = _mapper.Map<Models.OpportunityState>(request);

                data.LastModified = DateTime.UtcNow;
                data.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
                data.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

                var entry = _context.Add(data);
                await _context.SaveChangesAsync(cancellationToken);

                var _event = _mapper.Map<OpportunityStateCreatedDomainEvent>(data);
                data.AddDomainEvent(_event);

                return _mapper.Map<OpportunityStateResult>(data);
                

            }
            catch (Exceptions.OpportunityStateAlreadyExistsException ex)
            {
                // Log or handle the exception indicating the OpportunityState already exists
                _logger.LogError(ex, " OpportunityState already exists: {Message}", ex.Message);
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
                _logger.LogError(ex, "An unexpected error occurred while processing Add OpportunityStaterequest");
                throw new Exceptions.OpportunityStateAlreadyExistsException("Error in Creating a new OpportunityState ", ex); // Rethrow the exception to let the caller handle it
            }
        }
    }



    