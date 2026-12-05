using System.Text.RegularExpressions;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.AccountFeed;

/// <summary>A post or comment as Account Details reads it, with who it mentions.</summary>
public record AccountFeedComment(Guid Id, Guid UpdateId, string UserId, string CommentText, DateTime CreatedAt, List<string> MentionedUserIds);
public record AccountFeedItem(Guid Id, string UserId, string Content, DateTime CreatedAt, List<AccountFeedComment> Comments, List<string> MentionedUserIds);

/// <summary>
/// An account's Updates feed (a collaboration feed): posts, comments under them and the users they
/// mention. A mention is written in the text as @[Name](userId); the user ids are read from there,
/// kept in FeedMentions and each mentioned user is sent a Notification.
/// </summary>
public static class AccountFeedLog
{
    public const int ContentMaxLength = 4000;
    /// <summary>The newest posts read with the account.</summary>
    public const int PostsShown = 50;
    /// <summary>More mentions than this in one post are a paste, not a conversation.</summary>
    public const int MaxMentions = 25;

    private static readonly Regex Mention = new(@"@\[(?<name>[^\]\r\n]{1,100})\]\((?<id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)",
        RegexOptions.Compiled);

    /// <summary>The user ids a text mentions, each once, in the order written.</summary>
    public static List<string> MentionedUserIds(string? text) =>
        string.IsNullOrEmpty(text) ? new()
            : Mention.Matches(text).Select(m => m.Groups["id"].Value.ToLowerInvariant()).Distinct().Take(MaxMentions).ToList();

    /// <summary>The text as a notification shows it: @Name for each mention.</summary>
    public static string Plain(string text) => Mention.Replace(text, m => "@" + m.Groups["name"].Value);

    /// <summary>
    /// Adds a post to the account's feed, or a comment to one of its posts (updateId), with its
    /// mentions and a notification for each mentioned user other than the author. The caller saves.
    /// </summary>
    public static async Task<Guid> PostAsync(ApplicationDbContext context, Guid accountId, string content, Guid? updateId,
        string userId, CancellationToken cancellationToken)
    {
        var text = content.Trim();
        var account = await context.Set<CRM.Models.Account>().AsNoTracking()
            .Where(a => a.Id == accountId).Select(a => new { a.Id, a.Name, a.Description })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException($"There is no account with the id {accountId}.");
        var accountName = account.Name ?? account.Description ?? "an account";
        var now = DateTime.UtcNow;
        var mentions = MentionedUserIds(text);

        Guid postId;
        Guid? commentId = null;
        BuildingBlocks.Core.Model.Aggregate<Guid> saved;
        if (updateId is { } parentId)
        {
            var post = await context.Set<CRM.Models.AccountUpdate>().AsNoTracking()
                .Where(u => u.Id == parentId).Select(u => new { u.AccountId, u.UserId }).FirstOrDefaultAsync(cancellationToken);
            if (post is null || post.AccountId != accountId)
                throw new BuildingBlocks.Exceptions.NotFoundException("The update this comment answers is no longer on this account.");
            var comment = new CRM.Models.UpdateComment(parentId, userId, text) { Id = Guid.NewGuid(), CreatedAt = now, CreatedBy = userId };
            await context.AddAsync(comment, cancellationToken);
            postId = parentId;
            commentId = comment.Id;
            saved = comment;
            // Whoever posted is told of a reply, as Chatter does, unless they wrote it or are mentioned anyway.
            if (post.UserId != userId && !mentions.Contains(post.UserId.ToLowerInvariant()))
            {
                await CRM.Task.ActivityReminders.Notify(context, comment, post.UserId, $"New comment on your update on {accountName}",
                    Clip(Plain(text)), CRM.RecordHistory.HistoryEntities.Account, accountId, cancellationToken);
            }
        }
        else
        {
            var post = new CRM.Models.AccountUpdate(accountId, userId, text) { Id = Guid.NewGuid(), CreatedAt = now, CreatedBy = userId };
            await context.AddAsync(post, cancellationToken);
            postId = post.Id;
            saved = post;
        }

        foreach (var mentioned in mentions)
        {
            await context.AddAsync(new CRM.Models.FeedMention(postId, commentId, mentioned) { Id = Guid.NewGuid(), CreatedAt = now, CreatedBy = userId }, cancellationToken);
            if (string.Equals(mentioned, userId, StringComparison.OrdinalIgnoreCase)) { continue; }
            await CRM.Task.ActivityReminders.Notify(context, saved, mentioned, $"You were mentioned on {accountName}",
                Clip(Plain(text)), CRM.RecordHistory.HistoryEntities.Account, accountId, cancellationToken);
        }
        return commentId ?? postId;
    }

    /// <summary>The account's newest posts, newest first, each with its comments oldest first.</summary>
    public static async Task<List<AccountFeedItem>> ListAsync(ApplicationDbContext context, Guid accountId, CancellationToken cancellationToken)
    {
        var posts = await context.Set<CRM.Models.AccountUpdate>().AsNoTracking()
            .Where(u => u.AccountId == accountId)
            .OrderByDescending(u => u.CreatedAt)
            .Take(PostsShown)
            .Select(u => new { u.Id, u.UserId, u.Content, u.CreatedAt })
            .ToListAsync(cancellationToken);
        if (posts.Count == 0) { return new(); }
        var ids = posts.Select(p => p.Id).ToList();
        var comments = await context.Set<CRM.Models.UpdateComment>().AsNoTracking()
            .Where(c => ids.Contains(c.UpdateId))
            .OrderBy(c => c.CreatedAt)
            .Select(c => new { c.Id, c.UpdateId, c.UserId, c.CommentText, c.CreatedAt })
            .ToListAsync(cancellationToken);
        return posts.Select(p => new AccountFeedItem(p.Id, p.UserId, p.Content, p.CreatedAt,
            comments.Where(c => c.UpdateId == p.Id)
                .Select(c => new AccountFeedComment(c.Id, c.UpdateId, c.UserId, c.CommentText, c.CreatedAt, MentionedUserIds(c.CommentText)))
                .ToList(),
            MentionedUserIds(p.Content))).ToList();
    }

    private static string Clip(string text) => text.Length > 240 ? text[..237] + "..." : text;
}
