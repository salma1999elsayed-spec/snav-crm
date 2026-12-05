// CRM/Quote/Features/GettingByIdQuote/V1/GetByIdQuote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Quote.Features.GettingByIdQuote.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdQuote(Guid Id) : IQuery<QuoteResult>;

public class GetByIdQuoteHandler : IQueryHandler<GetByIdQuote, QuoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public GetByIdQuoteHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteResult> Handle(GetByIdQuote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Quote>().Include(x => x.Account).FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<QuoteResult>(entry) with { AccountName = ErpQuotes.AccountName(entry.Account) };
    }
}
