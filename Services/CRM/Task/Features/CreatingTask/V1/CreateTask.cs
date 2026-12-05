using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;

namespace CRM.Task.Features.CreatingTask.V1;
using BuildingBlocks.Web;
using CRM.Models;
public record CreateTask(string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate,
    Guid? TaskPriorityId, Guid? ActivityId, string? AttachedFile, string? AttachedFileName,
    string? Status = null, Guid? LeadId = null, Guid? ContactId = null, Guid? AccountId = null, Guid? OpportunityId = null,
    string? CallDisposition = null, Guid? CaseId = null, Guid? ParentTaskId = null,
    // Related To a contract, and Set Reminder (when, and how long before the due date that was).
    Guid? ContractId = null, DateTime? ReminderAt = null, int? ReminderMinutesBefore = null) : ICommand<CreateTaskResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record CreateTaskResult(Guid Id,
      string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate, Guid? TaskPriorityId, Guid? ActivityId
    , string? AttachedFile, string? AttachedFileName, string Status, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId,
    string? CallDisposition = null, Guid? ParentTaskId = null
    );
public record TaskCreatedDomainEvent(Guid Id,
       string? Code, string? Description, string? ArabicDescription, string? AssignedTo, DateTime? DeliveryDate, Guid? TaskPriorityId, Guid? ActivityId
     , string? AttachedFile, string? AttachedFileName, string Status, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId
     ) : IDomainEvent;

public class CreateTaskValidator : AbstractValidator<CreateTask>
{
    /// <summary>The longest task description the CRM pages send.</summary>
    public const int TaskDescriptionMax = 200;

    public CreateTaskValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(15).When(x => !string.IsNullOrEmpty(x.Code));
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(50);
        // A task's description (the CRM keeps it here; Description is its subject): any length up to
        // the 200 characters its page allows, as Update takes it. Three-to-eighty refused short
        // notes and long ones, and with them the whole task.
        RuleFor(x => x.ArabicDescription).MaximumLength(TaskDescriptionMax).When(x => !string.IsNullOrEmpty(x.ArabicDescription));
    }
}
public class CreateTaskHandler : ICommandHandler<CreateTask, CreateTaskResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateTaskHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ITaskValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;
    public CreateTaskHandler(ApplicationDbContext context, ILogger<CreateTaskHandler> logger, IMapper mapper, ITaskValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }
    public async System.Threading.Tasks.Task<CreateTaskResult> Handle(CreateTask request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateTask), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Task>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.TaskAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
        var dataa = _mapper.Map<Task>(request);
        dataa.CaseId = request.CaseId;
        dataa.ContractId = request.ContractId;
        (dataa.ReminderAt, dataa.ReminderMinutesBefore, _) = ActivityReminders.Apply(null, null, request.ReminderAt, request.ReminderMinutesBefore);
        // On a contact or opportunity it is the account's too; on a converted lead, what the lead became's.
        var links = await ActivityLinks.CompleteAsync(_context, new ActivityRecordLinks(dataa.LeadId, dataa.ContactId, dataa.AccountId, dataa.OpportunityId, dataa.CaseId), cancellationToken);
        (dataa.LeadId, dataa.ContactId, dataa.AccountId, dataa.OpportunityId) = (links.LeadId, links.ContactId, links.AccountId, links.OpportunityId);
        dataa.ParentTaskId = await ActivityThreads.ParentOrNullAsync(_context, request.ParentTaskId, dataa.Id, cancellationToken);
        dataa.Status = string.IsNullOrWhiteSpace(request.Status) ? "Not Started" : request.Status;
        // A task created done (a logged call) took place now unless it says when: it is dated, and
        // its completion recorded, rather than left with no date in the activity lists.
        if (string.Equals(dataa.Status, "Completed", StringComparison.OrdinalIgnoreCase))
        {
            dataa.DeliveryDate ??= DateTime.UtcNow;
            dataa.CompletedDateTime ??= dataa.DeliveryDate;
        }
        dataa.LastModified = DateTime.UtcNow;
        dataa.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
        var entry = (await _context.AddAsync(dataa, cancellationToken));
        // A task or call logged against a New lead is the first contact with it.
        await CRM.Leads.LeadStatusRules.MarkContactedIfNewAsync(_context, request.LeadId, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<TaskCreatedDomainEvent>(dataa);
        dataa.AddDomainEvent(_event);

        if (!string.IsNullOrWhiteSpace(request.AssignedTo))
        {
            var mail = new Mail
            {
                TaskId = dataa.Id,
                Subject = "Task " + request.Description,
                FromUserId = _userProvider.GetCurrentUserId(),
                ToUserId = request.AssignedTo,
                IsAccepted = false,
                IsFinished = false,
                CreatedAt = DateTime.UtcNow,
                CreatedBy = _userProvider.GetCurrentUserId() ?? "0",
            };
            await _context.AddAsync(mail, cancellationToken);
            await _context.SaveChangesAsync(cancellationToken);
        }
        return _mapper.Map<CreateTaskResult>(dataa);
    }
}