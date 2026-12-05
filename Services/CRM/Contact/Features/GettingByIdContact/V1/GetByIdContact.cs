using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Contact.Features.GettingByIdContact.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdContact(Guid Id) : IQuery<ContactResult>;
    public record GetByIdContactResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdContactValidator : AbstractValidator<GetByIdContact>
    {
        public GetByIdContactValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdContactHandler : IQueryHandler<GetByIdContact, ContactResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdContactHandler> _logger;

        public GetByIdContactHandler(ApplicationDbContext context, ILogger<GetByIdContactHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ContactResult> Handle(GetByIdContact request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdContact), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<Contact>().Include(t => t.Account).Where(t=>t.Id==request.Id).FirstOrDefaultAsync();
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            var result = _mapper.Map<ContactResult>(entry);
            await CRM.Contact.ContactReportsTo.FillNamesAsync(_context, new[] { result }, cancellationToken);
            return result;
        }
    }
}
