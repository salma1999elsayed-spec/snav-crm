// CRM/Contract/Features/DeletingContract/V1/DeleteContract.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Contract.Features.DeletingContract.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteContract(Guid Id) : ICommand<bool>;

public class DeleteContractHandler : ICommandHandler<DeleteContract, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteContractHandler> _logger;
    private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
    public DeleteContractHandler(ApplicationDbContext context, ILogger<DeleteContractHandler> logger,
        BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteContract request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Contract>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        // Its owner (the user who created it; the Contract Owner column) or an administrator, as for a case.
        CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, null, entry.CreatedBy, "delete this contract");
        // Once sent for approval or activated it is part of the record: terminate it instead.
        if (entry.Status != ContractStatuses.Draft)
            throw new BuildingBlocks.Exceptions.ConflictException("Only a Draft contract can be deleted. Terminate an activated one instead.");

        _context.Set<CRM.Models.Contract>().Remove(entry);
        return true;
    }
}