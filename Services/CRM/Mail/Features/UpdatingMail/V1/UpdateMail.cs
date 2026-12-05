using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Mail.Features.UpdatingMail.V1;
using CRM.Models;
using CRM.Mails;
using BuildingBlocks.Web;
using static System.Runtime.InteropServices.JavaScript.JSType;

public record UpdateMail(Guid Id,


      Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate
  ) : ICommand<UpdateMailResult>, IInternalCommand;

public record UpdateMailResult(Guid Id, Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate);


public record MailUpdatedDomainEvent(Guid Id, Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate) : IDomainEvent;
    
public class UpdateMailValidator : AbstractValidator<UpdateMail>
{
    public UpdateMailValidator()
    {
        //RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Subject).NotEmpty();
    }
}

public class UpdateMailHandler : ICommandHandler<UpdateMail, UpdateMailResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateMailHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IMailValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateMailHandler(ApplicationDbContext context, ILogger<UpdateMailHandler> logger, IMapper mapper, IMailValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateMailResult> Handle(UpdateMail request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateMail), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateMail>(request), cancellationToken);



        var entry = exist with
        {
     
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "0",
            //FromUserId= int.Parse(_userProvider.GetCurrentUserId() ?? "1"),
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };

          entry = _mapper.Map<Mail>(request);
        //entry.FromUserId = int.Parse(_userProvider.GetCurrentUserId() ?? "1");

        entry.FromUserId =
                      _userProvider.GetCurrentUserId();
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<MailUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateMailResult>(entry);
    }
}
