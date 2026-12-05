using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Mail.Features.GettingByIdMail.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdMail(Guid Id) : IQuery<MailResult>;
    public record GetByIdMailResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdMailValidator : AbstractValidator<GetByIdMail>
    {
        public GetByIdMailValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdMailHandler : IQueryHandler<GetByIdMail, MailResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdMailHandler> _logger;

        public GetByIdMailHandler(ApplicationDbContext context, ILogger<GetByIdMailHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<MailResult> Handle(GetByIdMail request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdMail), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<Mail>().Include(t => t.Task).ThenInclude(t => t.TaskPriority).Where(t=>t.Id==request.Id).FirstOrDefaultAsync();
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<MailResult>(entry);
        }
    }
}
