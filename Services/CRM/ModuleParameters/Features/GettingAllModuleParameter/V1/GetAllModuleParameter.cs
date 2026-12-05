using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;
using CRM.ModuleParameters.Models;
using App.Grpc.Protobuf.Common.v1.DTO;
using CRM.Data;

namespace CRM.ModuleParameters.Features.GettingAllModuleParameter.V1
{
    public record GetAllModuleParameter(List<string>? Ids, string Search = "") : IQuery<GetAllModuleParameterResult>
    {
        public CommonGetAllReqDto? GrpcReq { get; set; }
    }
    public record GetAllModuleParameterResult(List<ModuleParameterResult> Items);
    public class GetAllModuleParameterValidator : AbstractValidator<GetAllModuleParameter>
    {
        public GetAllModuleParameterValidator()
        {
        }
    }
    public class GetAllModuleParameterHandler : IQueryHandler<GetAllModuleParameter, GetAllModuleParameterResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllModuleParameterHandler> _logger;

        public GetAllModuleParameterHandler(ApplicationDbContext context, ILogger<GetAllModuleParameterHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllModuleParameterResult> Handle(GetAllModuleParameter request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllModuleParameter), request);

            // Guard against null request
            Guard.Against.Null(request, nameof(request));

            var filters = request.GrpcReq?.Filters;

            // Build the IQueryable for ModuleParameters with necessary includes and filters
            IQueryable<ModuleParameter> query = _context.Set<ModuleParameter>()                   
                .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                    (string.IsNullOrEmpty(request.Search) 
                        || x!.Name!.Contains(request.Search)
                        || x!.Value!.Contains(request.Search)
                        || x!.Description!.Contains(request.Search)
                        ));

            // Apply filters and orders to the IQueryable
            var listFromDb = await query
                .ApplyFilters<ModuleParameter, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, CommonPropFilterItemDto>(), _logger)
                .ApplyOrders<ModuleParameter, Guid>(request.GrpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, CommonPropOrderValue>(), _logger)
                .ToListAsync();

            // Map filtered ModuleParameters to ModuleParameterResult
            var entries = listFromDb.Select(f => _mapper.Map<ModuleParameterResult>(f)).ToList();

            // Return the result
            return new GetAllModuleParameterResult(entries);
        }
    }
}
