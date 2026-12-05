using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    /// <summary>
    /// A post on an account's Updates feed (a collaboration feed): internal collaboration about the
    /// account, seen by every user who opens it. Mentions are written in the content as
    /// @[Name](userId) and kept apart in FeedMentions. CreatedAt says when.
    /// </summary>
    public record AccountUpdate : Aggregate<Guid>
    {
        public Guid AccountId { get; set; }
        /// <summary>The user id of who posted it.</summary>
        public string UserId { get; set; }
        public string Content { get; set; }

        public virtual Account? Account { get; set; }
        public virtual ICollection<UpdateComment> Comments { get; set; } = new List<UpdateComment>();

        public AccountUpdate(Guid accountId, string userId, string content)
        {
            AccountId = accountId;
            UserId = userId;
            Content = content;
        }
    }

    /// <summary>A comment (reply) on an account update.</summary>
    public record UpdateComment : Aggregate<Guid>
    {
        public Guid UpdateId { get; set; }
        /// <summary>The user id of who wrote it.</summary>
        public string UserId { get; set; }
        public string CommentText { get; set; }

        public virtual AccountUpdate? Update { get; set; }

        public UpdateComment(Guid updateId, string userId, string commentText)
        {
            UpdateId = updateId;
            UserId = userId;
            CommentText = commentText;
        }
    }

    /// <summary>A user tagged in an account update, or in one of its comments (CommentId).</summary>
    public record FeedMention : Aggregate<Guid>
    {
        public Guid UpdateId { get; set; }
        public Guid? CommentId { get; set; }
        public string MentionedUserId { get; set; }

        public FeedMention(Guid updateId, Guid? commentId, string mentionedUserId)
        {
            UpdateId = updateId;
            CommentId = commentId;
            MentionedUserId = mentionedUserId;
        }
    }
}
