using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.Sector.Features.CreatingSector.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateSector(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateSectorResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateSectorResult(Guid Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record SectorCreatedDomainEvent(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : IDomainEvent;

public class CreateSectorValidator : AbstractValidator<CreateSector>
{
    public CreateSectorValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateSectorHandler : ICommandHandler<CreateSector, CreateSectorResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateSectorHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ISectorValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateSectorHandler(ApplicationDbContext context, ILogger<CreateSectorHandler> logger, IMapper mapper, ISectorValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateSectorResult> Handle(CreateSector request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateSector), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Sector>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("Sector Id already exists!");
            throw new Exceptions.SectorAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<Sector>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<SectorCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateSectorResult>(dataa);
    }
}
