using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.ModuleParameters.Models;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.ModuleParameters.Features.GettingByIdModuleParameter.V1
{
    public record GetByIdModuleParameter(Guid? Id) : IQuery<ModuleParameterResult>;
    public record GetByIdModuleParameterResult: ModuleParameterResult;
    public class GetByIdModuleParameterValidator : AbstractValidator<GetByIdModuleParameter>
    {
        public GetByIdModuleParameterValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdModuleParameterHandler : IQueryHandler<GetByIdModuleParameter, ModuleParameterResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdModuleParameterHandler> _logger;

        public GetByIdModuleParameterHandler(ApplicationDbContext context, ILogger<GetByIdModuleParameterHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ModuleParameterResult> Handle(GetByIdModuleParameter request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdModuleParameter), request);

            // Guard against null request
            Guard.Against.Null(request, nameof(request));

            // Validate request Id
            if (request.Id is not Guid id || id == Guid.Empty) throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");

            // A well-known parameter id (asked for by the web client) finds the tenant's parameter of that name.
            var entry = await CRM.ModuleParameters.WellKnownModuleParameters.WithIdOrAlias(_context.Set<ModuleParameter>(), id).FirstOrDefaultAsync(cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.NotFoundException($"No record was found with the ID: {request.Id}");               

            // Map the found ModuleParameter to ModuleParameterResult
            return _mapper.Map<ModuleParameterResult>(entry);                
        }
    }
}
