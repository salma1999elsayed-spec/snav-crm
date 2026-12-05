

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace CRM.Department.Features.GettingAllDepartment.V1
{
    public record GetAllDepartment(List<string>? Ids, string search = "") : IQuery<GetAllDepartmentResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }

    public record GetAllDepartmentResult(List<DepartmentResult> Items);

    public class GetAllDepartmentValidator : AbstractValidator<GetAllDepartment>
    {
        public GetAllDepartmentValidator()
        {
        }
    }

    public class GetAllDepartmentHandler : IQueryHandler<GetAllDepartment, GetAllDepartmentResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllDepartmentHandler> _logger;

        public GetAllDepartmentHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetAllDepartmentHandler> logger)
        {
            _mapper = mapper;
            _context = context;
            _logger = logger;
        }

        public async Task<GetAllDepartmentResult> Handle(GetAllDepartment request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllDepartment), request);
            Guard.Against.Null(request, nameof(request));
            var filters = request.grpcReq?.Filters;

            IQueryable<Models.Department> DepartmentsObj = _context.Set<Models.Department>()
                            .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                (string.IsNullOrEmpty(request.search) || x.Name.Contains(request.search)));

            var FiltersObj = (await DepartmentsObj
                    .ApplyFilters<Models.Department, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                .ApplyOrders<Models.Department, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                .ToListAsync());


            List<DepartmentResult> entries = new List<DepartmentResult>();
            try
            {
                entries = FiltersObj.Select(f => _mapper.Map<DepartmentResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df = ex.ToString();
            }

            return new GetAllDepartmentResult(entries);

        }
    }
}



