using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Sector.Features.GettingAllSector.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllSector(List<string>? Ids, string search = "") : IQuery<GetAllSectorResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllSectorResult(List<SectorResult> Items);


 
    public class GetAllSectorValidator : AbstractValidator<GetAllSector>
    {
        public GetAllSectorValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllSectorHandler : IQueryHandler<GetAllSector, GetAllSectorResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllSectorHandler> _logger;

        public GetAllSectorHandler(ApplicationDbContext context, ILogger<GetAllSectorHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllSectorResult> Handle(GetAllSector request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllSector), request);
            Guard.Against.Null(request, nameof(request));
            List<Sector> Sectors = new List<Sector>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<Sector> Sectors1 = _context.Set<Sector>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await Sectors1
                    .ApplyFilters<Sector, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<Sector, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<SectorResult> entries =new List<SectorResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<SectorResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = Sectors.Select(f => _mapper.Map<SectorItemDto>(f)).ToList();

            return new GetAllSectorResult(entries);
        }
    }
}
