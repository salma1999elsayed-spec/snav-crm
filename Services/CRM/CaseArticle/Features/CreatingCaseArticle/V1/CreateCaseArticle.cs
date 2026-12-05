// CRM/CaseArticle/Features/CreatingCaseArticle/V1/CreateCaseArticle.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.CaseArticle.Features.CreatingCaseArticle.V1;
using CRM.Models;

public record CreateCaseArticle(Guid CaseId, Guid KnowledgeArticleId) : ICommand<CaseArticleResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record CaseArticleCreatedDomainEvent(Guid Id, Guid CaseId, Guid KnowledgeArticleId) : IDomainEvent;

public class CreateCaseArticleValidator : AbstractValidator<CreateCaseArticle>
{
    public CreateCaseArticleValidator()
    {
        RuleFor(x => x.CaseId).NotEmpty();
        RuleFor(x => x.KnowledgeArticleId).NotEmpty();
    }
}

public class CreateCaseArticleHandler : ICommandHandler<CreateCaseArticle, CaseArticleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCaseArticleHandler> _logger;
    private readonly IMapper _mapper;
    public CreateCaseArticleHandler(ApplicationDbContext context, ILogger<CreateCaseArticleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CaseArticleResult> Handle(CreateCaseArticle request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));

        var caseExists = await _context.Set<CRM.Models.Case>().AnyAsync(x => x.Id == request.CaseId, cancellationToken);
        if (!caseExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Case with this Id ({request.CaseId})");

        var article = await _context.Set<CRM.Models.KnowledgeArticle>().FindAsync(new object[] { request.KnowledgeArticleId }, cancellationToken);
        if (article is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO KnowledgeArticle with this Id ({request.KnowledgeArticleId})");
        // Only a published article is attached to a case, as in a standard CRM knowledge base.
        if (article.PublicationStatus != CRM.Models.KnowledgeArticleStatuses.Published)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Only a published article can be attached to a case.");

        var duplicate = await _context.Set<CRM.Models.CaseArticle>()
            .AnyAsync(x => x.CaseId == request.CaseId && x.KnowledgeArticleId == request.KnowledgeArticleId, cancellationToken);
        if (duplicate)
            throw new Exceptions.CaseArticleAlreadyExistsException();

        var newEntity = new CRM.Models.CaseArticle(request.CaseId, request.KnowledgeArticleId) { Id = request.Id, KnowledgeArticle = article };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<CaseArticleCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CaseArticleResult>(entry);
    }
}
