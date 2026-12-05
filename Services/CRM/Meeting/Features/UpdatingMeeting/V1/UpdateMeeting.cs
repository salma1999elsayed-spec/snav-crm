

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Meeting.Models;
using CRM.Data;

namespace CRM.Meeting.Features.UpdatingMeeting.V1;

public record UpdateMeeting(
    Guid Id,
    string Title,
    string Description,
    Guid ContactId,
    DateTime From,
    DateTime To



) : ICommand<MeetingResult>, IInternalCommand;


public record MeetingUpdatedDomainEvent : MeetingResult, IDomainEvent;

public class UpdateMeetingValidator : AbstractValidator<UpdateMeeting>
{
    public UpdateMeetingValidator()
    {

    }
}


public class UpdateMeetingHandler : ICommandHandler<UpdateMeeting, MeetingResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateMeetingHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IMeetingValidations _validations;

    public UpdateMeetingHandler(ApplicationDbContext context, ILogger<UpdateMeetingHandler> logger, IMapper mapper, IMeetingValidations validations)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
    }

    public async Task<MeetingResult> Handle(UpdateMeeting request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));

        _logger.LogInformation("Handling {Command} with Request {Request}", nameof(UpdateMeeting), request);

        var existingMeeting = await _context.Set<Models.Meeting>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (existingMeeting == null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }


        await _validations.UpdateValidation(request, cancellationToken);

        existingMeeting.Title = !string.IsNullOrEmpty(request.Title) ? request.Title : existingMeeting.Title;
        existingMeeting.Description = !string.IsNullOrEmpty(request.Description) ? request.Description : existingMeeting.Description;
        existingMeeting.ContactId = request.ContactId;
        existingMeeting.From = request.From;
        existingMeeting.To = request.To;


        existingMeeting.Contact = await _context.Set<CRM.Models.Contact>().FindAsync(new object[] { request.ContactId }, cancellationToken);


        // Track changes to save
        _context.Entry(existingMeeting).State = EntityState.Modified;

        var MeetingUpdatedEvent = _mapper.Map<MeetingUpdatedDomainEvent>(existingMeeting);
        existingMeeting.AddDomainEvent(MeetingUpdatedEvent);


        return _mapper.Map<MeetingResult>(existingMeeting);
    }
}



