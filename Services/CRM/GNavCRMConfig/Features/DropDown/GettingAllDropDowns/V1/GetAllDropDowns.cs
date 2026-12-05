using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.CRMConfig.Features.DropDown.GettingAllDropDowns.V1
{
    public record GetAllDropDowns(string Search) : IQuery<GetAllDropDownsResult>
    {
    
    }
    public record GetAllDropDownsResult(List<DropDownResult> Items);
    public class GetAllDropDownsValidator : AbstractValidator<GetAllDropDowns>
    {
        public GetAllDropDownsValidator()
        {
            RuleFor(x => x.Search).NotNull().WithMessage("{PropertyName} is required!");
        }
    }
    public class GetAllDropDownsHandler : IQueryHandler<GetAllDropDowns, GetAllDropDownsResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllDropDownsHandler> _logger;

        public GetAllDropDownsHandler(ApplicationDbContext context, ILogger<GetAllDropDownsHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllDropDownsResult> Handle(GetAllDropDowns request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllDropDowns), request);
            Guard.Against.Null(request, nameof(request));

            List<Models.DropDown> dropDowns = await _context.Set<Models.DropDown>()
                            .Where(x => x.IsEnabled == true && x.Type.ToLower().Trim() == request.Search.ToLower().Trim())
                            .ToListAsync();
            List<Models.DropDown> item1 = (dropDowns, cancellationToken).Item1;
            var qry = item1.Select(f => _mapper.Map<DropDownResult>(f)).ToList();

            
            return new GetAllDropDownsResult(qry);
        }
    }
}
