// CRM/Payment/Features/GettingAllPayment/V1/GetAllPayment.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Payment.Features.GettingAllPayment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllPayment(Guid? InvoiceId, DateTime? From, DateTime? To) : IQuery<List<PaymentResult>>;

public class GetAllPaymentHandler : IQueryHandler<GetAllPayment, List<PaymentResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetAllPaymentHandler> _logger;
    public GetAllPaymentHandler(ApplicationDbContext context, ILogger<GetAllPaymentHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<List<PaymentResult>> Handle(GetAllPayment request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Payment>().AsNoTracking();
        if (request.InvoiceId.HasValue) query = query.Where(x => x.InvoiceId == request.InvoiceId.Value);
        if (request.From.HasValue) query = query.Where(x => x.PaymentDate >= request.From.Value.Date);
        if (request.To.HasValue) query = query.Where(x => x.PaymentDate <= request.To.Value.Date);

        var entries = await query.OrderBy(x => x.PaymentDate).ToListAsync(cancellationToken);
        return entries.Select(PaymentResult.From).ToList();
    }
}
