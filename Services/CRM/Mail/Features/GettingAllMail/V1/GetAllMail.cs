using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Mail.Features.GettingAllMail.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllMail(List<string>? Ids, string search = "") : IQuery<GetAllMailResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllMailResult(List<MailResult> Items);


 
    public class GetAllMailValidator : AbstractValidator<GetAllMail>
    {
        public GetAllMailValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllMailHandler : IQueryHandler<GetAllMail, GetAllMailResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllMailHandler> _logger;

        public GetAllMailHandler(ApplicationDbContext context, ILogger<GetAllMailHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllMailResult> Handle(GetAllMail request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllMail), request);
            Guard.Against.Null(request, nameof(request));
            List<Mail> Mails = new List<Mail>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<Mail> Mails1 = _context.Set<Mail>()  .Include(t=>t.Task).ThenInclude(t=>t.TaskPriority)
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Subject.ToString() == request.search));


            var dfsdfsdfd = (await Mails1
                    .ApplyFilters<Mail, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<Mail, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<MailResult> entries =new List<MailResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<MailResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = Mails.Select(f => _mapper.Map<MailItemDto>(f)).ToList();

            return new GetAllMailResult(entries);
        }
    }
}
