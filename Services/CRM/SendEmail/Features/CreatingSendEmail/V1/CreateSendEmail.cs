

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using CRM.Messaging;

namespace CRM.SendEmail.Features.CreatingSendEmail.V1;
public record CreateSendEmail(
    string Name,
    string Subject,
    string Email,
    string body,
    string Type

    ) : ICommand<SendEmailResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record SendEmailCreatedDomainEvent : SendEmailResult, IDomainEvent;

public class CreateSendEmailValidator : AbstractValidator<CreateSendEmail>
{
    public CreateSendEmailValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Name is Required");
        RuleFor(x => x.Subject).NotEmpty().WithMessage("Subject is Required");
        RuleFor(x => x.body).NotEmpty().WithMessage("Body is Required");
        RuleFor(x => x.Type).NotEmpty().WithMessage("Type is Required");
        RuleFor(x => x.Email).EmailAddress().NotEmpty().WithMessage("Email is Required");

    }
}

public class CreateSendEmailHandler : ICommandHandler<CreateSendEmail, SendEmailResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateSendEmailHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ISendEmailValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public CreateSendEmailHandler(ApplicationDbContext context, ILogger<CreateSendEmailHandler> logger, IMapper mapper,
        ISendEmailValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<SendEmailResult> Handle(CreateSendEmail request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateSendEmail), request);
        Guard.Against.Null(request, nameof(request));
        try
        {
            // Check if the SendEmail with the provided Id already exists
            var exist = await _context.Set<Models.SendEmail>().FindAsync(request.Id, cancellationToken);
            if (exist is not null)
            {
                throw new Exceptions.SendEmailAlreadyExistsException($" SendEmailrecord with ID {request.Id} already exists.");
            }

            // Validate the request data before adding
            await _validations.AddValidation(request, cancellationToken);

            var data = _mapper.Map<Models.SendEmail>(request);


            //Send Email Event
            var SendEmailEvent = new RequestForSendMailCreatedDomainEvent()
            {
                CcRecipients = null, // CC recipients (if any)
                ToName = data.Name, // Recipient's name
                ToAddress = data.Email ?? "", // Recipient's email address
                Attachments = null, // Attachments (if any)
                BccRecipients = null, // BCC recipients (if any)
                ConfigId = null, // Email configuration ID (optional)
                Content = data.body,// Email body content
                Subject = data.Subject, // Email subject line
                TempletId = null, // Template ID (if any)
                dynamicData = null, // dynamicData (if any)
            };


            var entry = _context.Add(data);
            await _context.SaveChangesAsync(cancellationToken);

            var _event = _mapper.Map<SendEmailCreatedDomainEvent>(data);
            data.AddDomainEvent(_event);
            data.AddDomainEvent(SendEmailEvent);

            return _mapper.Map<SendEmailResult>(data);


        }
        catch (Exceptions.SendEmailAlreadyExistsException ex)
        {
            // Log or handle the exception indicating the SendEmail already exists
            _logger.LogError(ex, " SendEmail already exists: {Message}", ex.Message);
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
            _logger.LogError(ex, "An unexpected error occurred while processing Add SendEmailrequest");
            throw new Exceptions.SendEmailAlreadyExistsException("Error in Creating a new SendEmail ", ex); // Rethrow the exception to let the caller handle it
        }
    }
}



