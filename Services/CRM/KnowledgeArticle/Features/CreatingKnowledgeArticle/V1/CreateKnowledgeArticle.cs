// CRM/KnowledgeArticle/Features/CreatingKnowledgeArticle/V1/CreateKnowledgeArticle.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.KnowledgeArticle.Features.CreatingKnowledgeArticle.V1;
using CRM.Models;

public record CreateKnowledgeArticle(string Title, string? Body, string? Category, Guid? CaseId, bool IsPublished) : ICommand<KnowledgeArticleResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public string? ArticleNumber { get; init; }
    public string? UrlName { get; init; }
    public string? Summary { get; init; }
    /// <summary>Draft, Published or Archived. Left out, it follows IsPublished.</summary>
    public string? PublicationStatus { get; init; }
    public string? ValidationStatus { get; init; }
    public bool VisibleInternal { get; init; } = true;
    public bool VisibleCustomer { get; init; }
    public string? Owner { get; init; }
}
public record KnowledgeArticleCreatedDomainEvent(Guid Id, string Title, string? Body, string? Category, Guid? CaseId, bool IsPublished) : IDomainEvent;

public class CreateKnowledgeArticleValidator : AbstractValidator<CreateKnowledgeArticle>
{
    public CreateKnowledgeArticleValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.UrlName).MaximumLength(255);
        RuleFor(x => x.ArticleNumber).MaximumLength(50);
        RuleFor(x => x.PublicationStatus)
            .Must(s => string.IsNullOrEmpty(s) || KnowledgeArticleStatuses.All.Contains(s))
            .WithMessage("Publication status must be one of: " + string.Join(", ", KnowledgeArticleStatuses.All));
    }
}

public class CreateKnowledgeArticleHandler : ICommandHandler<CreateKnowledgeArticle, KnowledgeArticleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateKnowledgeArticleHandler> _logger;
    private readonly IMapper _mapper;
    public CreateKnowledgeArticleHandler(ApplicationDbContext context, ILogger<CreateKnowledgeArticleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<KnowledgeArticleResult> Handle(CreateKnowledgeArticle request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateKnowledgeArticle), request);
        Guard.Against.Null(request, nameof(request));

        var status = string.IsNullOrEmpty(request.PublicationStatus)
            ? (request.IsPublished ? KnowledgeArticleStatuses.Published : KnowledgeArticleStatuses.Draft)
            : request.PublicationStatus;
        var newEntity = new CRM.Models.KnowledgeArticle(request.Title, request.Body, request.Category, request.CaseId,
            status == KnowledgeArticleStatuses.Published)
        {
            Id = request.Id,
            ArticleNumber = request.ArticleNumber,
            UrlName = request.UrlName,
            Summary = request.Summary,
            PublicationStatus = status,
            ValidationStatus = request.ValidationStatus,
            VisibleInternal = request.VisibleInternal,
            VisibleCustomer = request.VisibleCustomer,
            Owner = request.Owner,
            PublishedDate = status == KnowledgeArticleStatuses.Published ? DateTime.UtcNow : null,
            ArchivedDate = status == KnowledgeArticleStatuses.Archived ? DateTime.UtcNow : null,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<KnowledgeArticleCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return KnowledgeArticleResult.From(entry);
    }
}
