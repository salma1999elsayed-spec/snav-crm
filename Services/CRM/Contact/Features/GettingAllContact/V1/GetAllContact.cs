using CRM.Shared;
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Contact.Features.GettingAllContact.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllContact(List<string>? Ids, string search = "") : IQuery<GetAllContactResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllContactResult(List<ContactResult> Items);


 
    public class GetAllContactValidator : AbstractValidator<GetAllContact>
    {
        public GetAllContactValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllContactHandler : IQueryHandler<GetAllContact, GetAllContactResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllContactHandler> _logger;

        public GetAllContactHandler(ApplicationDbContext context, ILogger<GetAllContactHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllContactResult> Handle(GetAllContact request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllContact), request);
            Guard.Against.Null(request, nameof(request));
            List<Contact> Contacts = new List<Contact>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<Contact> Contacts1 = _context.Set<Contact>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Code.ToString() == request.search));
            var dfsdfsdfd = (await Contacts1
                    .ApplyCrmFilters<Contact, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrdersOrNewest<Contact, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ContactResult> entries =new List<ContactResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ContactResult>(f)).ToList();

            }
            catch (Exception ex)    
            {
                var df=ex.ToString();
            }
 
    

            await CRM.Contact.ContactReportsTo.FillNamesAsync(_context, entries, cancellationToken);
            //var entries = Contacts.Select(f => _mapper.Map<ContactItemDto>(f)).ToList();

            return new GetAllContactResult(entries);
        }
    }
}
