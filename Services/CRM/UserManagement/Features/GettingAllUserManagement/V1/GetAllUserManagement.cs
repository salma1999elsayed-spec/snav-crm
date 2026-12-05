

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.UserManagement.Features.GettingAllUserManagement.V1
{
    public record GetAllUserManagement(List<string>? Ids, string search = "") : IQuery<GetAllUserManagementResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }

    public record GetAllUserManagementResult(List<UserManagementResult> Items);

    public class GetAllUserManagementValidator : AbstractValidator<GetAllUserManagement>
    {
        public GetAllUserManagementValidator()
        {
        }
    }

    public class GetAllUserManagementHandler : IQueryHandler<GetAllUserManagement, GetAllUserManagementResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllUserManagementHandler> _logger;

        public GetAllUserManagementHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetAllUserManagementHandler> logger)
        {
            _mapper = mapper;
            _context = context;
            _logger = logger;
        }

        public async Task<GetAllUserManagementResult> Handle(GetAllUserManagement request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllUserManagement), request);
            Guard.Against.Null(request, nameof(request));
            var filters = request.grpcReq?.Filters;

            IQueryable<Models.UserManagement> UserManagementsObj = _context.Set<Models.UserManagement>()
                            .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                (string.IsNullOrEmpty(request.search) || x.UserId.Contains(request.search) || x.ManagerUserId.Contains(request.search) || x.DepartmentId.ToString().Contains(request.search)));

            var FiltersObj = (await UserManagementsObj
                    .ApplyFilters<Models.UserManagement, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                .ApplyOrders<Models.UserManagement, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                .ToListAsync());

            var depts = await _context.Set<Department.Models.Department>().ToListAsync();

            List<UserManagementResult> entries = new List<UserManagementResult>();
            try
            {
                entries = FiltersObj.Select(f =>
                {
                    var mappedData = _mapper.Map<UserManagementResult>(f);

                    if (!string.IsNullOrEmpty(mappedData.DepartmentId))
                    {
                        mappedData.DepartmentName = depts.Where(x => x.Id == mappedData.DepartmentId.String_To_guid()).Select(x => x.Name).FirstOrDefault();
                    }

                    return mappedData;
                } ).ToList();

            }
            catch (Exception ex)
            {
                var df = ex.ToString();
            }

            return new GetAllUserManagementResult(entries);

        }
    }
}



