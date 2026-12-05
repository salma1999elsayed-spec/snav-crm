using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.AccountType.Features.UpdatingAccountType.V1;
using CRM.Models;
using CRM.AccountTypes;
using BuildingBlocks.Web;

public record UpdateAccountType(Guid Id, string? Code
, string? Description
, string? ArabicDescription
  ) : ICommand<UpdateAccountTypeResult>, IInternalCommand;

public record UpdateAccountTypeResult(Guid Id, string? Code
, string? Description
, string? ArabicDescription);


public record AccountTypeUpdatedDomainEvent(Guid Id, string? Code
, string? Description
, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateAccountTypeValidator : AbstractValidator<UpdateAccountType>
{
    public UpdateAccountTypeValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateAccountTypeHandler : ICommandHandler<UpdateAccountType, UpdateAccountTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateAccountTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IAccountTypeValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateAccountTypeHandler(ApplicationDbContext context, ILogger<UpdateAccountTypeHandler> logger, IMapper mapper, IAccountTypeValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateAccountTypeResult> Handle(UpdateAccountType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateAccountType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<AccountType>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateAccountType>(request), cancellationToken);



        var entry = exist with
        {
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "",
     
             
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<AccountTypeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateAccountTypeResult>(entry);
    }
}
