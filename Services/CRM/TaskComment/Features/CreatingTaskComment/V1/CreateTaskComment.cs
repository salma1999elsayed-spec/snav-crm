// CRM/TaskComment/Features/CreatingTaskComment/V1/CreateTaskComment.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.TaskComment.Features.CreatingTaskComment.V1;

public record CreateTaskComment(Guid TaskId, string Comment) : ICommand<TaskCommentResult>, IInternalCommand;

public class CreateTaskCommentValidator : AbstractValidator<CreateTaskComment>
{
    public CreateTaskCommentValidator()
    {
        RuleFor(x => x.TaskId).NotEmpty();
        RuleFor(x => x.Comment).NotEmpty().MaximumLength(4000);
    }
}

public class CreateTaskCommentHandler : ICommandHandler<CreateTaskComment, TaskCommentResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateTaskCommentHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public CreateTaskCommentHandler(ApplicationDbContext context, ILogger<CreateTaskCommentHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<TaskCommentResult> Handle(CreateTaskComment request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, TaskId {TaskId}", nameof(CreateTaskComment), request.TaskId);
        Guard.Against.Null(request, nameof(request));

        if (!await _context.Set<CRM.Models.Task>().AnyAsync(t => t.Id == request.TaskId, cancellationToken))
            throw new BuildingBlocks.Exceptions.NotFoundException("Task not found " + request.TaskId);

        var userId = _userProvider.GetCurrentUserId() ?? "0";
        var comment = new CRM.Models.TaskComment
        {
            Id = Guid.NewGuid(),
            TaskId = request.TaskId,
            Comment = request.Comment.Trim(),
            CreatedBy = userId,
            CreatedAt = DateTime.UtcNow,
            LastModifiedBy = userId,
        };
        await _context.AddAsync(comment, cancellationToken);
        return TaskCommentResult.From(comment);
    }
}
