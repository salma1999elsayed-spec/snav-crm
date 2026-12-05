using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Campaign.Features.GettingByIdCampaign.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdCampaign(Guid Id) : IQuery<CampaignResult>;

    public class GetByIdCampaignValidator : AbstractValidator<GetByIdCampaign>
    {
        public GetByIdCampaignValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }

    public class GetByIdCampaignHandler : IQueryHandler<GetByIdCampaign, CampaignResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdCampaignHandler> _logger;

        public GetByIdCampaignHandler(ApplicationDbContext context, ILogger<GetByIdCampaignHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<CampaignResult> Handle(GetByIdCampaign request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdCampaign), request);
            Guard.Against.Null(request, nameof(request));
            if (request.Id == Guid.Empty)
                throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");

            var entry = await _context.Set<CRM.Models.Campaign>().Where(t => t.Id == request.Id).FirstOrDefaultAsync(cancellationToken);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<CampaignResult>(entry);
        }
    }
}
