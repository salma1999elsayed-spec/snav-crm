using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using BuildingBlocks.Web;

namespace CRM.AccountFeed.Features.PostingAccountFeed.V1;

/// <summary>A post on the account's Updates feed, or a comment on one of its posts (UpdateId). Returns the new id.</summary>
public record PostAccountFeed(Guid AccountId, string Content, Guid? UpdateId) : ICommand<Guid>, IInternalCommand;

public class PostAccountFeedValidator : AbstractValidator<PostAccountFeed>
{
    public PostAccountFeedValidator()
    {
        RuleFor(x => x.AccountId).NotEmpty();
        RuleFor(x => x.Content).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Write something to post.")
            .MaximumLength(AccountFeedLog.ContentMaxLength);
    }
}

public class PostAccountFeedHandler : ICommandHandler<PostAccountFeed, Guid>
{
    private readonly ApplicationDbContext _context;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ILogger<PostAccountFeedHandler> _logger;

    public PostAccountFeedHandler(ApplicationDbContext context, ICurrentTenantAndUserProvider userProvider, ILogger<PostAccountFeedHandler> logger)
    {
        _context = context;
        _userProvider = userProvider;
        _logger = logger;
    }

    public async Task<Guid> Handle(PostAccountFeed request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        _logger.LogInformation("CommandHandler {Command}, Account {AccountId}, Reply to {UpdateId}", nameof(PostAccountFeed), request.AccountId, request.UpdateId);
        var userId = _userProvider.GetCurrentUserId();
        if (string.IsNullOrWhiteSpace(userId))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Sign in to post on an account.");
        var id = await AccountFeedLog.PostAsync(_context, request.AccountId, request.Content, request.UpdateId, userId, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return id;
    }
}
