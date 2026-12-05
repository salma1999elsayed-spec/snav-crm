

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using CRM.Messaging;
using CRM.Shared;

namespace CRM.Meeting.Features.CreatingMeeting.V1;
public record CreateMeeting(
    string Title,
    string Description,
    Guid ContactId,
    DateTime From,
    DateTime To,
    string MeetingUrl


    ) : ICommand<MeetingResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record MeetingCreatedDomainEvent : MeetingResult, IDomainEvent;

public class CreateMeetingValidator : AbstractValidator<CreateMeeting>
{
    public CreateMeetingValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("Title is Required");
        RuleFor(x => x.Description).NotEmpty().WithMessage("Description is Required");
        RuleFor(x => x.ContactId).NotEmpty().WithMessage("ContactId is Required");
    }
}

public class CreateMeetingHandler : ICommandHandler<CreateMeeting, MeetingResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateMeetingHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IMeetingValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly IHelperMethod _helperMethod;

    public CreateMeetingHandler(ApplicationDbContext context, ILogger<CreateMeetingHandler> logger, IMapper mapper,
        IMeetingValidations validations, ICurrentTenantAndUserProvider userProvider, IHelperMethod helperMethod)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _helperMethod = helperMethod;
    }

    public async Task<MeetingResult> Handle(CreateMeeting request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateMeeting), request);
        Guard.Against.Null(request, nameof(request));
        try
        {
            // Check if the Meeting with the provided Id already exists
            var exist = await _context.Set<Models.Meeting>().FindAsync(request.Id, cancellationToken);
            if (exist is not null)
            {
                throw new Exceptions.MeetingAlreadyExistsException($" Meetingrecord with ID {request.Id} already exists.");
            }

            // Validate the request data before adding
            await _validations.AddValidation(request, cancellationToken);

            var data = _mapper.Map<Models.Meeting>(request);

            data.LastModified = DateTime.UtcNow;
            data.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
            data.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

            var entry = _context.Add(data);
            await _context.SaveChangesAsync(cancellationToken);


            data.Contact = await _context.Set<CRM.Models.Contact>().FindAsync(new object[] { request.ContactId }, cancellationToken);


            #region Sending Emails

            //TimeSpan duration = data.From - data.To;
            string durationString = _helperMethod.GetMeetingDuration(data.From, data.To);
            string startDate = data.From.ToString("dddd, MMMM d, yyyy h:mm tt");

            string CustomerEmailContent = EmailTemplates.MeetingNotification(
                                                            data.Contact!.FullName ?? "",
                                                            data.Title ?? "",
                                                            data.Description ?? "",
                                                            startDate,
                                                            durationString,
                                                            data.MeetingUrl ?? ""
                                                        );// Email body content

            var sendEmailEvent = new RequestForSendMailCreatedDomainEvent()
            {
                CcRecipients = null, // CC recipients (if any)
                ToName = data.Contact.FullName, // Recipient's name
                ToAddress = data.Contact.Email ?? "", // Recipient's email address
                Attachments = null, // Attachments (if any)
                BccRecipients = null, // BCC recipients (if any)
                ConfigId = null, // Email configuration ID (optional)
                Content = CustomerEmailContent, // Email body content
                Subject = "Meeting", // Email subject line
                TempletId = null, // Template ID (if any)
                dynamicData = null, // dynamicData (if any)
            };


            #endregion


            var _event = _mapper.Map<MeetingCreatedDomainEvent>(data);
            data.AddDomainEvent(_event);

            

            return _mapper.Map<MeetingResult>(data);


        }
        catch (Exceptions.MeetingAlreadyExistsException ex)
        {
            // Log or handle the exception indicating the Meeting already exists
            _logger.LogError(ex, " Meeting already exists: {Message}", ex.Message);
            throw; // Rethrow the exception to let the caller handle it
        }
        catch (ValidationException ex)
        {
            // Log or handle the validation exception
            _logger.LogError(ex, "Validation exception occurred: {Message}", ex.Message);
            throw; // Rethrow the exception to let the caller handle it
        }
        catch (DbUpdateException ex)
        {
            // Log or handle any other unexpected exception
            _logger.LogError(ex, "An unexpected error occurred while processing Add Meetingrequest");
            throw new Exceptions.MeetingAlreadyExistsException("Error in Creating a new Meeting ", ex); // Rethrow the exception to let the caller handle it
        }
    }
}



