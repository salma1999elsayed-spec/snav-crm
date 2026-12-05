// CRM/RecordHistory/Features/GettingRecordHistory/V1/GetRecordHistory.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.RecordHistory.Features.GettingRecordHistory.V1;

/// <summary>The history of one record, newest first.</summary>
public record GetRecordHistory(string EntityName, Guid RecordId) : IQuery<List<RecordHistoryResult>>;

public class GetRecordHistoryValidator : AbstractValidator<GetRecordHistory>
{
    public GetRecordHistoryValidator()
    {
        RuleFor(x => x.EntityName).Must(e => HistoryEntities.All.Contains(e))
            .WithMessage($"EntityName must be one of: {string.Join(", ", HistoryEntities.All)}.");
        RuleFor(x => x.RecordId).NotEmpty();
    }
}

public class GetRecordHistoryHandler : IQueryHandler<GetRecordHistory, List<RecordHistoryResult>>
{
    private readonly ApplicationDbContext _context;

    public GetRecordHistoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<List<RecordHistoryResult>> Handle(GetRecordHistory request, CancellationToken cancellationToken)
    {
        return await _context.Set<CRM.Models.RecordHistory>()
            .Where(h => h.EntityName == request.EntityName && h.RecordId == request.RecordId)
            .OrderByDescending(h => h.CreatedAt)
            .Select(h => new RecordHistoryResult(h.Id, h.EntityName, h.RecordId, h.Field, h.OldValue, h.NewValue, h.CreatedBy, h.CreatedAt))
            .ToListAsync(cancellationToken);
    }
}
