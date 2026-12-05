using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Activity.Features.UpdatingActivity.V1;
using CRM.Models;
using CRM.Activitys;
using BuildingBlocks.Web;

public record UpdateActivity(Guid Id, 
  string? Code,

  string? Description,

  string? ArabicDescription,

  Guid? ActivityTypeId,

  Guid? ActivityStateId,

  Guid? ActivityPriorityId,

  Guid? AccountId,

  DateTime? StartDateTime,

  DateTime? EndDateTime,

  bool? AllDay,

  string? Subject,

  string? Agenda,

  string? Summary,

  string? Result,

  string? Interest,

  string? NextSteps,

  DateTime? NextIntermediateDate,

  string? ActionPoints,

  string? AttachedFile,

  string? AttachedFileName,

  Guid? OpportunityId = null,
  Guid? ParentTaskId = null,
  // Who the meeting is with: null keeps it, the empty Guid removes it.
  Guid? ContactId = null,
  Guid? LeadId = null,
  // Null keeps each of these; the empty Guid removes a contract or case, minutes -1 the reminder.
  string? Location = null,
  Guid? ContractId = null,
  Guid? CaseId = null,
  DateTime? ReminderAt = null,
  int? ReminderMinutesBefore = null
  ) : ICommand<UpdateActivityResult>, IInternalCommand;

public record UpdateActivityResult(Guid Id, string? Code, string? Description, string? ArabicDescription, Guid? ActivityTypeId, Guid? ActivityStateId, Guid? ActivityPriorityId, Guid? AccountId, DateTime? StartDateTime, DateTime? EndDateTime, bool? AllDay, string? Subject, string? Agenda, string? Summary, string? Result, string? Interest, string? NextSteps, DateTime? NextIntermediateDate, string? ActionPoints
// , byte[]? AttachedFile
, string? AttachedFileName, Guid? OpportunityId = null, Guid? ParentTaskId = null);


public record ActivityUpdatedDomainEvent(Guid Id, string? Code, string? Description, string? ArabicDescription ,Guid? ActivityTypeId, Guid? ActivityStateId, Guid? ActivityPriorityId, Guid? AccountId, DateTime? StartDateTime, DateTime? EndDateTime, bool? AllDay, string? Subject, string? Agenda, string? Summary, string? Result, string? Interest, string? NextSteps, DateTime? NextIntermediateDate, string? ActionPoints, string? AttachedFile, string? AttachedFileName) : IDomainEvent;
    
public class UpdateActivityValidator : AbstractValidator<UpdateActivity>
{
    public UpdateActivityValidator()
    {
        // As on create: a code the create took must not stop the record being edited.
        RuleFor(x => x.Code).MaximumLength(20);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateActivityHandler : ICommandHandler<UpdateActivity, UpdateActivityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateActivityHandler(ApplicationDbContext context, ILogger<UpdateActivityHandler> logger, IMapper mapper, IActivityValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateActivityResult> Handle(UpdateActivity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivity), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Activity>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, null, exist.CreatedBy, "change this meeting");

        await _validations.UpdateValidation(_mapper.Map<UpdateActivity>(request), cancellationToken);



        var entry = exist with
        {
          AccountId = request.AccountId,
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "",
              ActionPoints=request.ActionPoints,
              ActivityPriorityId=request.ActivityPriorityId,    
              ActivityStateId=request.ActivityStateId,  
              ActivityTypeId=request.ActivityTypeId,    
              AllDay=request.AllDay,
              Summary=request.Summary,
              Agenda=request.Agenda,
              AttachedFile=request.AttachedFile,
              EndDateTime=request.EndDateTime,
              Interest  = request.Interest, 
              NextSteps=request.NextSteps,
              Subject=request.Subject,  
              StartDateTime=request.StartDateTime,
              Result=request.Result,
              NextIntermediateDate=request.NextIntermediateDate,
              AttachedFileName=request.AttachedFileName,
              OpportunityId = request.OpportunityId ?? exist.OpportunityId,
              ContactId = request.ContactId is null ? exist.ContactId : (request.ContactId == Guid.Empty ? null : request.ContactId),
              LeadId = request.LeadId is null ? exist.LeadId : (request.LeadId == Guid.Empty ? null : request.LeadId),
              Location = request.Location is null ? exist.Location : (string.IsNullOrWhiteSpace(request.Location) ? null : request.Location.Trim()),
              ContractId = request.ContractId is null ? exist.ContractId : (request.ContractId == Guid.Empty ? null : request.ContractId),
              CaseId = request.CaseId is null ? exist.CaseId : (request.CaseId == Guid.Empty ? null : request.CaseId),
              ParentTaskId = request.ParentTaskId.HasValue
                  ? await CRM.Task.ActivityThreads.ParentOrNullAsync(_context, request.ParentTaskId, exist.Id, cancellationToken)
                  : exist.ParentTaskId,
      
             
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        var (reminderAt, reminderMinutes, reminderChanged) = CRM.Task.ActivityReminders.Apply(exist.ReminderAt, exist.ReminderMinutesBefore, request.ReminderAt, request.ReminderMinutesBefore);
        // A moved meeting keeps its reminder the same time before its new start.
        if (request.ReminderAt is null && reminderMinutes is { } minutes && entry.StartDateTime is { } start && entry.StartDateTime != exist.StartDateTime)
        {
            reminderAt = start.AddMinutes(-minutes);
            reminderChanged = true;
        }
        entry = entry with { ReminderAt = reminderAt, ReminderMinutesBefore = reminderMinutes, ReminderSentAt = reminderChanged ? null : exist.ReminderSentAt };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<ActivityUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateActivityResult>(entry);
    }
}
