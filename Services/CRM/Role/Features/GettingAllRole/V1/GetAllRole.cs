using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Role.Features.GettingAllRole.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllRole() : IQuery<System.Collections.Generic.List<RoleResult>>;

public class GetAllRoleHandler : IQueryHandler<GetAllRole, System.Collections.Generic.List<RoleResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllRoleHandler> _logger;
    public GetAllRoleHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllRoleHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<RoleResult>> Handle(GetAllRole request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.Role>().ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<RoleResult>>(entries);
    }
}