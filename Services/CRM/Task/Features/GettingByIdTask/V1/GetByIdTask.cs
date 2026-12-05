using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Task.Features.GettingByIdTask.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdTask(Guid Id) : IQuery<TaskResult>;
    public record GetByIdTaskResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdTaskValidator : AbstractValidator<GetByIdTask>
    {
        public GetByIdTaskValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdTaskHandler : IQueryHandler<GetByIdTask, TaskResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdTaskHandler> _logger;

        public GetByIdTaskHandler(ApplicationDbContext context, ILogger<GetByIdTaskHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<TaskResult> Handle(GetByIdTask request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdTask), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<Task>().Include(t => t.Activity).Include(t => t.TaskPriority) .Include(t => t.TaskPriority)
                .Where(t=>t.Id==request.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            var result = _mapper.Map<TaskResult>(entry);
            await FillRecordNamesAsync(result, entry, cancellationToken);
            return result;
        }

        /// <summary>
        /// The names of the lead or contact (who) and the account or opportunity (what) the task is
        /// about, and the activity it follows up on, so the full record can show and link them.
        /// </summary>
        private async System.Threading.Tasks.Task FillRecordNamesAsync(TaskResult result, Task entry, CancellationToken cancellationToken)
        {
            if (entry.LeadId.HasValue)
            {
                result.LeadName = await _context.Set<Lead>().AsNoTracking().Where(x => x.Id == entry.LeadId.Value)
                    .Select(x => ((x.FirstName ?? "") + " " + (x.LastName ?? "")).Trim()).FirstOrDefaultAsync(cancellationToken);
            }
            if (entry.ContactId.HasValue)
            {
                result.ContactName = await _context.Set<Contact>().AsNoTracking().Where(x => x.Id == entry.ContactId.Value)
                    .Select(x => x.FullName ?? ((x.FirstName ?? "") + " " + (x.LastName ?? "")).Trim()).FirstOrDefaultAsync(cancellationToken);
            }
            if (entry.AccountId.HasValue)
            {
                result.AccountName = await _context.Set<Account>().AsNoTracking().Where(x => x.Id == entry.AccountId.Value)
                    .Select(x => x.Name ?? x.Description).FirstOrDefaultAsync(cancellationToken);
            }
            if (entry.OpportunityId.HasValue)
            {
                result.OpportunityName = await _context.Set<Opportunity>().AsNoTracking().Where(x => x.Id == entry.OpportunityId.Value)
                    .Select(x => x.Name ?? x.Description).FirstOrDefaultAsync(cancellationToken);
            }
            (result.ParentType, result.ParentSubject) = await ActivityThreads.ParentSummaryAsync(_context, entry.ParentTaskId, cancellationToken);
        }
    }
}
