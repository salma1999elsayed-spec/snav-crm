using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.AccountType.Features.GettingAllAccountType.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllAccountType(List<string>? Ids, string search = "") : IQuery<GetAllAccountTypeResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllAccountTypeResult(List<AccountTypeResult> Items);


 
    public class GetAllAccountTypeValidator : AbstractValidator<GetAllAccountType>
    {
        public GetAllAccountTypeValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllAccountTypeHandler : IQueryHandler<GetAllAccountType, GetAllAccountTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllAccountTypeHandler> _logger;

        public GetAllAccountTypeHandler(ApplicationDbContext context, ILogger<GetAllAccountTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllAccountTypeResult> Handle(GetAllAccountType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllAccountType), request);
            Guard.Against.Null(request, nameof(request));
            List<AccountType> AccountTypes = new List<AccountType>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<AccountType> AccountTypes1 = _context.Set<AccountType>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search)
                                  || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await AccountTypes1
                    .ApplyFilters<AccountType, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<AccountType, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<AccountTypeResult> entries =new List<AccountTypeResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<AccountTypeResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = AccountTypes.Select(f => _mapper.Map<AccountTypeItemDto>(f)).ToList();

            return new GetAllAccountTypeResult(entries);
        }
    }
}
