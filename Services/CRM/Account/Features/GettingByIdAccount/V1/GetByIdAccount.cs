using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Account.Features.GettingByIdAccount.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdAccount(Guid Id) : IQuery<AccountResult>;
    public record GetByIdAccountResult(Guid Id,

          string? Code, string? Description, string? ArabicDescription, string? Email, string? Phone, string? Fax, string? Url, string? Address, string? CityId, string? Note, Guid? AccountTypeId, Guid? SectorId, Guid? TotalEmployees, decimal? AnnualRevenue, string? OwnerName, string? BoardChairmanName, string? HrdirectorName, string? SalesDirectorName, string? ChiefExecutiveOfficerName, string? TrainingDirectorName, string? ServiceSupportDirectorName, string? FinancialDirectorName, string? ItdirectorName, string? OperationsDirectorName, string? Environment, string? LocationOnMap
        );
    public class GetByIdAccountValidator : AbstractValidator<GetByIdAccount>
    {
        public GetByIdAccountValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdAccountHandler : IQueryHandler<GetByIdAccount, AccountResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdAccountHandler> _logger;

        public GetByIdAccountHandler(ApplicationDbContext context, ILogger<GetByIdAccountHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        /// <summary>The most recent changes read with the account; Account History pages through them.</summary>
        public const int AccountHistoryLimit = 200;

        public async Task<AccountResult> Handle(GetByIdAccount request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdAccount), request);
            Guard.Against.Null(request, nameof(request));
      
            var entry = await _context.Set<Account>()
                .Include(t => t.AccountType).Include(t => t.Sector)
                .Where(t=>t.Id==request.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            var result = _mapper.Map<AccountResult>(entry);
            result.HistoryItems = await _context.Set<CRM.Models.RecordHistory>().AsNoTracking()
                .Where(h => h.EntityName == CRM.RecordHistory.HistoryEntities.Account && h.RecordId == entry.Id)
                .OrderByDescending(h => h.CreatedAt)
                .Take(AccountHistoryLimit)
                .Select(h => new CRM.RecordHistory.RecordHistoryResult(h.Id, h.EntityName, h.RecordId, h.Field, h.OldValue, h.NewValue, h.CreatedBy, h.CreatedAt))
                .ToListAsync(cancellationToken);
            result.UpdateItems = await CRM.AccountFeed.AccountFeedLog.ListAsync(_context, entry.Id, cancellationToken);
            return result;
        }
    }
}
