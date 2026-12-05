using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Sector.Features.UpdatingSector.V1;
using CRM.Models;
using CRM.Sectors;
using BuildingBlocks.Web;

public record UpdateSector(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateSectorResult>, IInternalCommand;

public record UpdateSectorResult(Guid Id, string? Code, string Description, string? ArabicDescription  );


public record SectorUpdatedDomainEvent(Guid Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateSectorValidator : AbstractValidator<UpdateSector>
{
    public UpdateSectorValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateSectorHandler : ICommandHandler<UpdateSector, UpdateSectorResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateSectorHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ISectorValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateSectorHandler(ApplicationDbContext context, ILogger<UpdateSectorHandler> logger, IMapper mapper, ISectorValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateSectorResult> Handle(UpdateSector request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateSector), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Sector>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateSector>(request), cancellationToken);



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


        var _event = _mapper.Map<SectorUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateSectorResult>(entry);
    }
}
