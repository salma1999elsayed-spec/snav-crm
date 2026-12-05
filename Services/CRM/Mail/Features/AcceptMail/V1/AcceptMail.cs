using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Mail.Features.UpdatingMail.V1;
using CRM.Models;
using CRM.Mails;
using BuildingBlocks.Web;
using CRM.Contact.Features.UpdatingContact.V1;
using Microsoft.EntityFrameworkCore;

public record AcceptMail(Guid Id
  ) : ICommand<AcceptMailResult>, IInternalCommand;

public record AcceptMailResult(Guid Id, string? TaskId, string? Subject, string? FromUserId, string? ToUserId, bool? IsAccepted, string? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, string? FinishedBy, DateTime? FinishDate);


public record MailAcceptdDomainEvent(Guid Id) : IDomainEvent;
    
public class AcceptMailValidator : AbstractValidator<AcceptMail>
{
    public AcceptMailValidator()
    {
        //RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Id).NotEmpty();
    }
}

public class AcceptMailHandler : ICommandHandler<AcceptMail, AcceptMailResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<AcceptMailHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IMailValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public AcceptMailHandler(ApplicationDbContext context, ILogger<AcceptMailHandler> logger, IMapper mapper, IMailValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<AcceptMailResult> Handle(AcceptMail request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(AcceptMail), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        exist.AcceptedBy = _userProvider.GetCurrentUserId().String_To_guid();
        exist.AcceptDate = DateTime.UtcNow;
        exist.IsAccepted = true;

        //This May will be to another service
        exist.FinishedBy = _userProvider.GetCurrentUserId().String_To_guid();
        exist.FinishDate = DateTime.UtcNow;
        exist.IsFinished = true;


        _context.Entry(exist).State = EntityState.Modified;

        var _event = _mapper.Map<MailAcceptdDomainEvent>(exist);
        exist.AddDomainEvent(_event);

        var result = _mapper.Map<AcceptMailResult>(exist);
        return result;
    }
}
