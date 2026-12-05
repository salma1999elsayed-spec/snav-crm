using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Task.Features.UpdatingTask.V1;
using CRM.Models;
using CRM.Tasks;
using BuildingBlocks.Web;

// The trailing fields are optional and null means "leave as stored", so the existing callers
// (and any client still on the old proto) neither need changing nor wipe them.
public record UpdateTask(Guid Id,
  string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate, Guid? TaskPriorityId, Guid? ActivityId, string? AttachedFile, string? AttachedFileName,
  string? Status = null, string? CallDisposition = null, DateTime? CompletedDateTime = null,
  Guid? LeadId = null, Guid? ContactId = null, Guid? AccountId = null, Guid? OpportunityId = null, Guid? CaseId = null,
  Guid? ParentTaskId = null,
  // Null keeps the contract, the empty Guid removes it. A reminder not sent is kept; minutes -1 removes it.
  Guid? ContractId = null, DateTime? ReminderAt = null, int? ReminderMinutesBefore = null
  ) : ICommand<UpdateTaskResult>, IInternalCommand;

public record UpdateTaskResult(Guid Id,
    string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate, Guid? TaskPriorityId, Guid? ActivityId
    ,string? AttachedFile
    , string? AttachedFileName,
    string? Status = null, string? CallDisposition = null, DateTime? CompletedDateTime = null,
    Guid? LeadId = null, Guid? ContactId = null, Guid? AccountId = null, Guid? OpportunityId = null, Guid? ParentTaskId = null);


public record TaskUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate, Guid? TaskPriorityId, Guid? ActivityId
    ,string? AttachedFile
    , string? AttachedFileName) : IDomainEvent;
    
public class UpdateTaskValidator : AbstractValidator<UpdateTask>
{
    public UpdateTaskValidator()
    {
        // As on create: a code the create took must not stop the record being edited.
        RuleFor(x => x.Code).MaximumLength(15);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateTaskHandler : ICommandHandler<UpdateTask, UpdateTaskResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateTaskHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ITaskValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateTaskHandler(ApplicationDbContext context, ILogger<UpdateTaskHandler> logger, IMapper mapper, ITaskValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateTaskResult> Handle(UpdateTask request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateTask), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Task>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        // Who it belongs to now, not who the update would give it to.
        CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, exist.AssignedTo, exist.CreatedBy, "change this task");

        await _validations.UpdateValidation(_mapper.Map<UpdateTask>(request), cancellationToken);



        var entry = exist with
        {
          AssignedTo = request.AssignedTo,
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "0",
      
      AttachedFile=request.AttachedFile,
     
      AttachedFileName=request.AttachedFileName,
            ActivityId=request.ActivityId,
            // A save without a date keeps the stored one (a call's date and time, a task's due date).
            DeliveryDate = request.DeliveryDate ?? exist.DeliveryDate,
            TaskPriorityId=request.TaskPriorityId,
            Status = request.Status ?? exist.Status,
            CallDisposition = request.CallDisposition ?? exist.CallDisposition,
            // Completed is stamped when it is first completed, and cleared when it is opened again.
            CompletedDateTime = CompletionOf(request.Status ?? exist.Status, request.CompletedDateTime ?? exist.CompletedDateTime),
            LeadId = request.LeadId ?? exist.LeadId,
            ContactId = request.ContactId ?? exist.ContactId,
            AccountId = request.AccountId ?? exist.AccountId,
            OpportunityId = request.OpportunityId ?? exist.OpportunityId,
            CaseId = request.CaseId ?? exist.CaseId,
            ContractId = request.ContractId is null ? exist.ContractId : (request.ContractId == Guid.Empty ? null : request.ContractId),
            ParentTaskId = request.ParentTaskId.HasValue
                ? await ActivityThreads.ParentOrNullAsync(_context, request.ParentTaskId, exist.Id, cancellationToken)
                : exist.ParentTaskId,
            

      
      
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        // On a contact or opportunity it is the account's too; on a converted lead, what the lead became's.
        var links = await ActivityLinks.CompleteAsync(_context, new ActivityRecordLinks(entry.LeadId, entry.ContactId, entry.AccountId, entry.OpportunityId, entry.CaseId), cancellationToken);
        entry = entry with { LeadId = links.LeadId, ContactId = links.ContactId, AccountId = links.AccountId, OpportunityId = links.OpportunityId };
        var (reminderAt, reminderMinutes, reminderChanged) = ActivityReminders.Apply(exist.ReminderAt, exist.ReminderMinutesBefore, request.ReminderAt, request.ReminderMinutesBefore);
        entry = entry with { ReminderAt = reminderAt, ReminderMinutesBefore = reminderMinutes, ReminderSentAt = reminderChanged ? null : exist.ReminderSentAt };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<TaskUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateTaskResult>(entry);
    }

    private static DateTime? CompletionOf(string? status, DateTime? completed) =>
        string.Equals(status, "Completed", StringComparison.OrdinalIgnoreCase) ? completed ?? DateTime.UtcNow : null;
}
