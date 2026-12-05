using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Label.Features.GettingAllLabel.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllLabel(bool? ActiveOnly) : IQuery<System.Collections.Generic.List<LabelResult>>;

public class GetAllLabelHandler : IQueryHandler<GetAllLabel, System.Collections.Generic.List<LabelResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllLabelHandler> _logger;
    public GetAllLabelHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllLabelHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<LabelResult>> Handle(GetAllLabel request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Label>().AsQueryable();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<LabelResult>>(entries);
    }
}