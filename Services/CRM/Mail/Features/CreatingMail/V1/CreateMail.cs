using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.Mail.Features.CreatingMail.V1;

using BuildingBlocks.Web;
using CRM.Models;

    public record CreateMail(
        Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate  
        ) : ICommand<CreateMailResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateMailResult(Guid Id,
  Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate
    );


public record MailCreatedDomainEvent(Guid Id,
       Guid? TaskId, string? Subject, Guid? FromUserId, Guid? ToUserId, bool? IsAccepted, Guid? AcceptedBy, DateTime? AcceptDate, bool? IsFinished, Guid? FinishedBy, DateTime? FinishDate

    ) : IDomainEvent;

public class CreateMailValidator : AbstractValidator<CreateMail>
{
    public CreateMailValidator()
    {
        RuleFor(x => x.Subject).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateMailHandler : ICommandHandler<CreateMail, CreateMailResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateMailHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IMailValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateMailHandler(ApplicationDbContext context, ILogger<CreateMailHandler> logger, IMapper mapper, IMailValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateMailResult> Handle(CreateMail request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateMail), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("Mail Id already exists!");
            throw new Exceptions.MailAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<Mail>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
        dataa.FromUserId = _userProvider.GetCurrentUserId() ;
            //== 0 ? 1: int.Parse(_userProvider.GetCurrentUserId() ); 
        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<MailCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateMailResult>(dataa);
    }
}
