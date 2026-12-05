// CRM/TaskComment/Features/GettingAllTaskComment/V1/GetAllTaskComment.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.TaskComment.Features.GettingAllTaskComment.V1;

/// <summary>A task's comments, oldest first.</summary>
public record GetAllTaskComment(Guid TaskId) : IQuery<System.Collections.Generic.List<TaskCommentResult>>;

public class GetAllTaskCommentValidator : AbstractValidator<GetAllTaskComment>
{
    public GetAllTaskCommentValidator()
    {
        RuleFor(x => x.TaskId).NotEmpty();
    }
}

public class GetAllTaskCommentHandler : IQueryHandler<GetAllTaskComment, System.Collections.Generic.List<TaskCommentResult>>
{
    private readonly ApplicationDbContext _context;

    public GetAllTaskCommentHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<TaskCommentResult>> Handle(GetAllTaskComment request, CancellationToken cancellationToken)
    {
        var rows = await _context.Set<CRM.Models.TaskComment>()
            .Where(c => c.TaskId == request.TaskId)
            .OrderBy(c => c.CreatedAt)
            .ToListAsync(cancellationToken);
        return rows.Select(TaskCommentResult.From).ToList();
    }
}
