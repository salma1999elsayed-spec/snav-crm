

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.GettingByIdOpportunityState.V1
    {
        public record GetByIdOpportunityState(Guid? Id) : IQuery<OpportunityStateResult>;

        public record GetByIdOpportunityStateResult : OpportunityStateResult;

        public class GetByIdOpportunityStateValidator : AbstractValidator<GetByIdOpportunityState>
        {
            public GetByIdOpportunityStateValidator() 
            {
                RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
            }
        }

        public class GetByIdOpportunityStateHandler : IQueryHandler<GetByIdOpportunityState, OpportunityStateResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetByIdOpportunityStateHandler> _logger;

            public GetByIdOpportunityStateHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetByIdOpportunityStateHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<OpportunityStateResult> Handle(GetByIdOpportunityState request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdOpportunityState), request);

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
                    var entry = await _context.Set<Models.OpportunityState>()
                        .FirstOrDefaultAsync(i => i.Id == request.Id, cancellationToken);

                    // If the entry is not found, throw NotFoundException
                    if (entry == null)
                    {
                        throw new BuildingBlocks.Exceptions.NotFoundException($"Record not found for ID: {request.Id}");
                    }


                    return _mapper.Map<OpportunityStateResult>(entry);
                }
                catch (Exception ex)
                {
                    // Log the error
                    _logger.LogError(ex, "An error occurred while processing GetByIdOpportunityState request");

                    throw new Exceptions.OpportunityStateAlreadyExistsException($" OpportunityState Getting by Id Failed.", ex);
                }
            }
        }


    }


    