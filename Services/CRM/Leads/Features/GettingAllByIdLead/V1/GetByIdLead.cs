using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

namespace CRM.Leads.Features.GettingAllByIdLead.V1
{
    public record GetAllByIdLead(Guid Id) : IQuery<LeadResult>;

    public class GetByIdLeadValidator : AbstractValidator<GetAllByIdLead>
    {
        public GetByIdLeadValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("{PropertyName} Id is required!");
        }
    }
    public class GetAllByIdLeadHandler : IQueryHandler<GetAllByIdLead, LeadResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllByIdLeadHandler> _logger;

        public GetAllByIdLeadHandler(ApplicationDbContext context, ILogger<GetAllByIdLeadHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        /*public async Task<LeadResult> Handle(GetAllByIdLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllByIdLead), request);
            Guard.Against.Null(request, nameof(request));
            var entry = await _context.Set<Lead>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<LeadResult>(entry);
        }*/
        public async Task<LeadResult> Handle(GetAllByIdLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllByIdLead), request);
            Guard.Against.Null(request, nameof(request));

            var entry = await _context.Set<Lead>()
                .Include(l => l.Account)
                .Include(l => l.LeadSource)
                .Include(l => l.LeadState)
                .Include(l => l.LeadType)
                // Include other related tables as needed
                .FirstOrDefaultAsync(l => l.Id == request.Id);

            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }

            return _mapper.Map<LeadResult>(entry);
        }

    }
}
