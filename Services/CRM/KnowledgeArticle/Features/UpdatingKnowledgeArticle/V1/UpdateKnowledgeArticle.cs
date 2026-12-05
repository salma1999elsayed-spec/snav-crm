// CRM/KnowledgeArticle/Features/UpdatingKnowledgeArticle/V1/UpdateKnowledgeArticle.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.KnowledgeArticle.Features.UpdatingKnowledgeArticle.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Replaces an article's editable fields. A move to Published stamps PublishedDate; a move to
/// Archived stamps ArchivedDate and ArchivedBy; a move back to Draft clears both.
/// </summary>
public record UpdateKnowledgeArticle(
    Guid Id, string Title, string? Body, string? Category, string? UrlName, string? Summary,
    string? PublicationStatus, string? ValidationStatus, bool VisibleInternal, bool VisibleCustomer,
    string? Owner, int ViewCount, string? ModifiedBy) : ICommand<KnowledgeArticleResult>, IInternalCommand;

public class UpdateKnowledgeArticleValidator : AbstractValidator<UpdateKnowledgeArticle>
{
    public UpdateKnowledgeArticleValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.UrlName).MaximumLength(255);
        RuleFor(x => x.ViewCount).GreaterThanOrEqualTo(0);
        RuleFor(x => x.PublicationStatus)
            .Must(s => string.IsNullOrEmpty(s) || KnowledgeArticleStatuses.All.Contains(s))
            .WithMessage("Publication status must be one of: " + string.Join(", ", KnowledgeArticleStatuses.All));
    }
}

public class UpdateKnowledgeArticleHandler : ICommandHandler<UpdateKnowledgeArticle, KnowledgeArticleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateKnowledgeArticleHandler> _logger;
    public UpdateKnowledgeArticleHandler(ApplicationDbContext context, ILogger<UpdateKnowledgeArticleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<KnowledgeArticleResult> Handle(UpdateKnowledgeArticle request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateKnowledgeArticle), request);
        Guard.Against.Null(request, nameof(request));
        var article = await _context.Set<CRM.Models.KnowledgeArticle>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var status = string.IsNullOrEmpty(request.PublicationStatus) ? article.PublicationStatus : request.PublicationStatus;
        if (status != article.PublicationStatus)
        {
            switch (status)
            {
                case KnowledgeArticleStatuses.Published:
                    article.PublishedDate = DateTime.UtcNow;
                    article.ArchivedDate = null;
                    article.ArchivedBy = null;
                    break;
                case KnowledgeArticleStatuses.Archived:
                    article.ArchivedDate = DateTime.UtcNow;
                    article.ArchivedBy = request.ModifiedBy;
                    break;
                default:
                    article.PublishedDate = null;
                    article.ArchivedDate = null;
                    article.ArchivedBy = null;
                    break;
            }
        }

        article.Title = request.Title;
        article.Body = request.Body;
        article.Category = request.Category;
        article.UrlName = request.UrlName;
        article.Summary = request.Summary;
        article.PublicationStatus = status;
        article.IsPublished = status == KnowledgeArticleStatuses.Published;
        article.ValidationStatus = request.ValidationStatus;
        article.VisibleInternal = request.VisibleInternal;
        article.VisibleCustomer = request.VisibleCustomer;
        article.Owner = request.Owner;
        // Views only count up: two devices reporting at once must not lose either's views.
        article.ViewCount = Math.Max(article.ViewCount, request.ViewCount);

        return KnowledgeArticleResult.From(article);
    }
}
