using BuildingBlocks.Web;
using CRM.Auth.ApiKeys;
using CRM.Leads.Features.CreatingLead.V1;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CRM.WebToLead
{
    /// <summary>A web form's submission.</summary>
    public sealed record WebToLeadRequest(string? FirstName, string? LastName, string? Company, string? Email, string? Phone,
        string? Title, string? Website, string? Description, string? City, string? Country);

    public sealed class WebToLeadValidator : AbstractValidator<WebToLeadRequest>
    {
        public WebToLeadValidator()
        {
            RuleFor(x => x.FirstName).NotEmpty().MaximumLength(100);
            RuleFor(x => x.LastName).NotEmpty().MaximumLength(100);
            RuleFor(x => x.Company).NotEmpty().MaximumLength(200);
            RuleFor(x => x.Email).MaximumLength(200).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email));
            RuleFor(x => x.Phone).MaximumLength(50);
            RuleFor(x => x).Must(x => !string.IsNullOrWhiteSpace(x.Email) || !string.IsNullOrWhiteSpace(x.Phone))
                .WithName("email").WithMessage("An e-mail address or a phone number is required.");
            RuleFor(x => x.Title).MaximumLength(100);
            RuleFor(x => x.Website).MaximumLength(255);
            RuleFor(x => x.Description).MaximumLength(2000);
            RuleFor(x => x.City).MaximumLength(100);
            RuleFor(x => x.Country).MaximumLength(100);
        }
    }

    /// <summary>
    /// <c>POST api/{tenant}/CRM/WebToLead/v1</c>: a public web form creates a lead. Authenticated by an API key with
    /// scope leads:create (X-Api-Key) of this tenant, from one of the key's allowed origins, within its rate limit.
    /// The lead goes through the normal create (validation, assignment rules), comes from lead source "Web", and is
    /// owned by the key's owner. The answer is the same 202 for a new lead and for a duplicate, so the form reveals
    /// nothing about the CRM's data.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/WebToLead/v1")]
    [ApiController]
    [Authorize(Policy = "ApiKey:" + ApiKeyScopes.LeadsCreate)]
    [EnableRateLimiting(ApiKeyAuthentication.RateLimitPolicy)]
    [EnableCors(ApiKeyAuthentication.WebFormsCorsPolicy)]
    [RequireApiKeyOrigin]
    public class WebToLeadEndpoint : ServiceControllerBase
    {
        private readonly CRM.Data.ApplicationDbContext _context;

        public WebToLeadEndpoint(ILogger<ServiceControllerBase> logger, CRM.Data.ApplicationDbContext context) : base(logger)
        {
            _context = context;
        }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] WebToLeadRequest request, CancellationToken ct)
        {
            var valid = await HttpContext.RequestServices.GetRequiredService<IValidator<WebToLeadRequest>>().ValidateAsync(request, ct);
            if (!valid.IsValid)
            {
                valid.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }

            var keyId = User.FindFirst(ApiKeyClaims.KeyId)?.Value;
            var owner = User.FindFirst(ApiKeyClaims.Owner)?.Value;
            var webSource = await _context.Set<CRM.Models.LeadSource>().AsNoTracking()
                .Where(s => s.Description == "Web").Select(s => (Guid?)s.Id).FirstOrDefaultAsync(ct);

            var command = new CreateLead(
                request.FirstName!.Trim(), request.LastName!.Trim(), request.Company!.Trim(),
                Salutation: null, Title: Trim(request.Title), Website: Trim(request.Website), Code: null,
                Description: Trim(request.Description), ArabicDescription: null, Amount: null, ExpectedCloseDate: null, Note: null,
                Phone: Trim(request.Phone), Email: Trim(request.Email),
                Street: null, City: Trim(request.City), StateProvince: null, Country: Trim(request.Country), ZipPostalCode: null,
                Industry: null, NumberOfEmployees: null, AnnualRevenue: null, EmailOptOut: false,
                LeadSourceId: webSource, CurrencyId: null, AccountId: null, LeadTypeId: null, AssignTo: null,
                SourceChannel: CRM.Shared.SourceChannels.Web)
            {
                OwnerId = owner,
            };
            try
            {
                var lead = await Mediator.Send(command, ct);
                _logger.LogInformation("Web-to-lead: lead {LeadId} created through API key {KeyId}", lead.Id, keyId);
            }
            catch (CRM.Leads.Exceptions.LeadAlreadyExistsException)
            {
                _logger.LogInformation("Web-to-lead: submission through API key {KeyId} matches an existing lead; not added", keyId);
            }
            return Results.Json(new { status = "received" }, statusCode: StatusCodes.Status202Accepted);
        }

        private static string? Trim(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }
}
