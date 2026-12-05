using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Contact.Features.MarkingContactLeftCompany.V1;

using BuildingBlocks.Core.Event;
using CRM.Models;

public record MarkContactAsLeftCompany(Guid Id) : ICommand<ContactResult>, IInternalCommand;
public record ReactivateContact(Guid Id) : ICommand<ContactResult>, IInternalCommand;

public class MarkContactAsLeftCompanyHandler : ICommandHandler<MarkContactAsLeftCompany, ContactResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public MarkContactAsLeftCompanyHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }
    public async Task<ContactResult> Handle(MarkContactAsLeftCompany request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        exist.Status = "Left Company";
        _context.Entry(exist).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<ContactResult>(exist);
    }
}

public class ReactivateContactHandler : ICommandHandler<ReactivateContact, ContactResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public ReactivateContactHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }
    public async Task<ContactResult> Handle(ReactivateContact request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        exist.Status = "Active";
        _context.Entry(exist).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<ContactResult>(exist);
    }
}