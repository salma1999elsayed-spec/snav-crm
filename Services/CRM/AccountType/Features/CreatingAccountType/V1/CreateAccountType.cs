using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.AccountType.Features.CreatingAccountType.V1;

using BuildingBlocks.Web;
using CRM.Models;





public record CreateAccountType(


     string? Code
, string? Description
, string? ArabicDescription


    ) : ICommand<CreateAccountTypeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateAccountTypeResult(Guid Id,
    string? Code
, string? Description
, string? ArabicDescription
    );


public record AccountTypeCreatedDomainEvent(Guid Id, 
     string? Code
, string? Description
, string? ArabicDescription
    ) : IDomainEvent;

public class CreateAccountTypeValidator : AbstractValidator<CreateAccountType>
{
    public CreateAccountTypeValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateAccountTypeHandler : ICommandHandler<CreateAccountType, CreateAccountTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAccountTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IAccountTypeValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateAccountTypeHandler(ApplicationDbContext context, ILogger<CreateAccountTypeHandler> logger, IMapper mapper, IAccountTypeValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateAccountTypeResult> Handle(CreateAccountType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateAccountType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<AccountType>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("AccountType Id already exists!");
            throw new Exceptions.AccountTypeAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<AccountType>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<AccountTypeCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateAccountTypeResult>(dataa);
    }
}
