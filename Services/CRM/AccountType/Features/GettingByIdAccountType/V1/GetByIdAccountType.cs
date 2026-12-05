using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.AccountType.Features.GettingByIdAccountType.V1
{
    using CRM.Models;
    public record GetByIdAccountType(Guid Id) : IQuery<AccountTypeResult>;
    public record GetByIdAccountTypeResult(Guid Id, string? Code
, string? Description
, string? ArabicDescription);
    public class GetByIdAccountTypeValidator : AbstractValidator<GetByIdAccountType>
    {
        public GetByIdAccountTypeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdAccountTypeHandler : IQueryHandler<GetByIdAccountType, AccountTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdAccountTypeHandler> _logger;

        public GetByIdAccountTypeHandler(ApplicationDbContext context, ILogger<GetByIdAccountTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<AccountTypeResult> Handle(GetByIdAccountType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdAccountType), request);
            Guard.Against.Null(request, nameof(request));
            
            var entry = await _context.Set<AccountType>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<AccountTypeResult>(entry);
        }
    }
}
