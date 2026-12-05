using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.LeadState.Features.GettingByIdLeadState.V1
{
    using CRM.LeadsState;
    using CRM.Models;
    public record GetByIdLeadState(Guid Id) : IQuery<LeadStateResult>;
    public class GetByIdLeadStateValidator : AbstractValidator<GetByIdLeadState>
    {
        public GetByIdLeadStateValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdLeadStateHandler : IQueryHandler<GetByIdLeadState, LeadStateResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdLeadStateHandler> _logger;

        public GetByIdLeadStateHandler(ApplicationDbContext context, ILogger<GetByIdLeadStateHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<LeadStateResult> Handle(GetByIdLeadState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdLeadState), request);
            Guard.Against.Null(request, nameof(request));
            var entry = await _context.Set<LeadState>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<LeadStateResult>(entry);
        }
    }
}
