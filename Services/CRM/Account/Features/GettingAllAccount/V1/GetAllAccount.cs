using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Account.Features.GettingAllAccount.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;
    using Microsoft.AspNetCore.Identity;
    using BuildingBlocks.Web;

    public record GetAllAccount(List<string>? Ids, string search = "") : IQuery<GetAllAccountResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllAccountResult(List<AccountResult> Items);


 
    public class GetAllAccountValidator : AbstractValidator<GetAllAccount>
    {
        public GetAllAccountValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllAccountHandler : IQueryHandler<GetAllAccount, GetAllAccountResult>
    {
        private readonly IMapper _mapper;
        
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllAccountHandler> _logger;
        private readonly CRM.Shared.IRecordVisibility _visibility;

        public GetAllAccountHandler(ApplicationDbContext context, ILogger<GetAllAccountHandler> logger, IMapper mapper, CRM.Shared.IRecordVisibility visibility)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _visibility = visibility;
        }

        public async Task<GetAllAccountResult> Handle(GetAllAccount request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllAccount), request);
            Guard.Against.Null(request, nameof(request));
            List<Account> Accounts = new List<Account>();

            var filters = request.grpcReq?.Filters;

            var visible = await _visibility.GetAsync(cancellationToken);

            var accountsQuery = CRM.Shared.RecordVisibilityExtensions.VisibleTo(_context.Set<Account>()
                .Include(t => t.AccountType)
                .Include(t => t.Sector),
                // Customers synced from the ERP (ErpId set) are shared master data, visible to every user.
                visible, a => a.OwnerId, a => a.ErpId != null)
                .Where(x => request.Ids != null
                    ? request.Ids.Contains(x.Id.ToString())
                    : (string.IsNullOrEmpty(request.search) || x.Description == request.search));

            // Apply Filters & Orders
            var filteredAccounts = await accountsQuery
                .ApplyFilters<Account, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                .ApplyOrdersOrNewest<Account, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                .ToListAsync();

            var accountEmails = filteredAccounts
       .Where(a => !string.IsNullOrEmpty(a.Email))
       .Select(a => a.Email)
       .ToList();

            var leadMap = await _context.Set<Lead>()
                .Where(l => l.Account != null && !string.IsNullOrEmpty(l.Account.Email) && accountEmails.Contains(l.Account.Email))
                .GroupBy(l => l.Account.Email)
                .ToDictionaryAsync(g => g.Key, g => g.Select(l => l.Description).ToList());

            // Map accounts
            var entries = filteredAccounts.Select(f => {
                var mappedData = _mapper.Map<AccountResult>(f);

                // Accounts synced from the ERP have no email; a null dictionary key would throw.
                if (!string.IsNullOrEmpty(f.Email) && leadMap.TryGetValue(f.Email, out var leadDescriptions))
                {
                    if (leadDescriptions.Count == 1)
                    {
                        mappedData.Notice = $"This Account is Linked With Lead: {leadDescriptions.First()}";
                    }
                    else
                    {
                        mappedData.Notice = $"This Account is Linked With {leadDescriptions.Count} Leads: {string.Join(", ", leadDescriptions)}";
                    }
                }

                return mappedData;
            }).ToList();

            return new GetAllAccountResult(entries);

        }
    }
}
