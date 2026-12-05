using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.Activity.Features.CreatingActivity.V1;

using BuildingBlocks.Web;
using CRM.Models;
 public record CreateActivity(   string? Code,  string? Description,  string? ArabicDescription ,Guid? ActivityTypeId, Guid? ActivityStateId,  Guid? ActivityPriorityId,  Guid? AccountId,  DateTime? StartDateTime,  DateTime? EndDateTime,  bool? AllDay,  string? Subject,  string? Agenda,  string? Summary,  string? Result,  string? Interest,  string? NextSteps,  DateTime? NextIntermediateDate,  string? ActionPoints,  string? AttachedFile,  string? AttachedFileName, Guid? OpportunityId = null, Guid? ParentTaskId = null,
    // Who the meeting is with.
    Guid? ContactId = null, Guid? LeadId = null,
    // Where, Related To a contract or case, and Set Reminder.
    string? Location = null, Guid? ContractId = null, Guid? CaseId = null, DateTime? ReminderAt = null, int? ReminderMinutesBefore = null ) : ICommand<CreateActivityResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateActivityResult(Guid Id,  string? Code,  string? Description,  string? ArabicDescription , Guid? ActivityTypeId,  Guid? ActivityStateId,  Guid? ActivityPriorityId,  Guid? AccountId,  DateTime? StartDateTime,  DateTime? EndDateTime,  bool? AllDay,  string? Subject,  string? Agenda,  string? Summary,  string? Result,  string? Interest,  string? NextSteps,  DateTime? NextIntermediateDate,  string? ActionPoints,
    //byte[]? AttachedFile,  
    string? AttachedFileName, Guid? OpportunityId = null, Guid? ParentTaskId = null );

 public record ActivityCreatedDomainEvent(Guid Id, string? Code,  string? Description,  string? ArabicDescription , Guid? ActivityTypeId,  Guid? ActivityStateId,  Guid? ActivityPriorityId,  Guid? AccountId,  DateTime? StartDateTime,  DateTime? EndDateTime,  bool? AllDay,  string? Subject,  string? Agenda,  string? Summary,  string? Result,  string? Interest,  string? NextSteps,  DateTime? NextIntermediateDate,  string? ActionPoints 
     //byte[]? AttachedFile
     , 
     string? AttachedFileName) : IDomainEvent;

public class CreateActivityValidator : AbstractValidator<CreateActivity>
{
    public CreateActivityValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(20);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(200);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(200);
        //RuleFor()
    }
}

public class CreateActivityHandler : ICommandHandler<CreateActivity, CreateActivityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateActivityHandler(ApplicationDbContext context, ILogger<CreateActivityHandler> logger, IMapper mapper, IActivityValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateActivityResult> Handle(CreateActivity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivity), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Activity>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("Activity Id already exists!");
            throw new Exceptions.ActivityAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<Activity>(request);
       dataa.OpportunityId = request.OpportunityId;
        // A meeting with a contact, or on an opportunity, is their account's too; one with a
        // converted lead is on what the lead became (ActivityLinks).
        var links = await CRM.Task.ActivityLinks.CompleteAsync(_context,
            new CRM.Task.ActivityRecordLinks(request.LeadId, request.ContactId, dataa.AccountId, dataa.OpportunityId, request.CaseId), cancellationToken);
        dataa.AccountId = links.AccountId;
        dataa.OpportunityId = links.OpportunityId;
        dataa.ContactId = links.ContactId;
        dataa.LeadId = links.LeadId;
        dataa.Location = string.IsNullOrWhiteSpace(request.Location) ? null : request.Location.Trim();
        dataa.ContractId = request.ContractId;
        dataa.CaseId = request.CaseId;
        (dataa.ReminderAt, dataa.ReminderMinutesBefore, _) = CRM.Task.ActivityReminders.Apply(null, null, request.ReminderAt, request.ReminderMinutesBefore);
       dataa.ParentTaskId = await CRM.Task.ActivityThreads.ParentOrNullAsync(_context, request.ParentTaskId, dataa.Id, cancellationToken);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<ActivityCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateActivityResult>(dataa);
    }
}
