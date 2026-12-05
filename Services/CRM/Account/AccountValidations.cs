using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.Account
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Account.Features.CreatingAccount.V1;
    using CRM.Account.Features.UpdatingAccount.V1;
    using CRM.Accounts.Features.DeletingAccount.V1;

    public interface IAccountValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateAccount r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateAccount r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteAccount r, CancellationToken cancellationToken);
    }

    public record AccountValidations : IAccountValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<AccountValidations> _logger;
        private readonly IMapper _mapper;
        private readonly IConfiguration _configuration;
        public AccountValidations(ApplicationDbContext context, ILogger<AccountValidations> logger, IMapper mapper, IConfiguration configuration)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _configuration = configuration;
        }

        /// <summary>
        /// The duplicate rule is on unless Accounts:BlockDuplicates is false. It can be switched off
        /// while the gateway does not carry AllowDuplicate yet: until then a confirmed duplicate
        /// arrives without it and is refused too.
        /// </summary>
        private bool BlockDuplicates => _configuration.GetValue("Accounts:BlockDuplicates", true);



        public async System.Threading.Tasks.Task AddValidation(CreateAccount request, CancellationToken cancellationToken)
        {
            // An account like an existing one (same name, website or phone) only once the user has
            // confirmed it is a different company: a lead conversion that skipped the Convert
            // dialog's check, or any other client, cannot add a duplicate account.
            if (!request.AllowDuplicate && BlockDuplicates)
            {
                var matches = await AccountDuplicates.FindAsync(_context, request.Name ?? request.Description, request.Url, request.Phone, cancellationToken);
                if (matches.Count > 0)
                {
                    var names = string.Join(", ", matches.Take(3).Select(m => m.Name)) + (matches.Count > 3 ? $" and {matches.Count - 3} more" : "");
                    var message = $"An account like this already exists ({names}). Use it, or confirm that this is a separate account.";
                    _logger.LogInformation("Account create refused as a possible duplicate of {AccountIds}", matches.Select(m => m.Id));
                    throw new BuildingBlocks.Exceptions.ConflictException(message)
                    {
                        Errors = new Dictionary<string, string[]>
                        {
                            { "DuplicateAccount", new[] { message } },
                            { "MatchingAccountIds", matches.Select(m => m.Id.ToString()).ToArray() },
                        }
                    };
                }
            }

            //if (!request.Description.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Account>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
            //    if (_Exists is not null)
            //        throw new BuildingBlocks.Exceptions.ConflictException($"Account Code ({request.Code}) Already Exists ") 
            //        { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"Account Code ({request.Code}) Already Exists ") } } } };
            //}
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateAccount request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Account>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            //if (!request.Description.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Account>().Where(x => x.Code == request.Code 
            //    //&& request.Id != x.Id
                
            //    ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

            //    if (_Exists is not null)
            //    {
            //        if (_Exists.Id!=request.Id)
            //        {
            //            throw new BuildingBlocks.Exceptions.ConflictException("Account Code (" + request.Code + ") Already Exists")
            //            {
            //                Errors = new Dictionary<string, string[]>
            //        { { nameof( request.Description), new[] { ("Account Code (" + request.Code     + ") Already Exists") } } }
            //            };
            //        }
                 

            //    }
                  
            //}
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteAccount request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Account>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            var LeadExist = await _context.Set<Lead>().Where(x => x.AccountId == request.Id).FirstOrDefaultAsync(cancellationToken);
            if (LeadExist is not null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Account has related Leads !");
            }

            var OpportunityExist = await _context.Set<Opportunity>().Where(x => x.AccountId == request.Id).FirstOrDefaultAsync(cancellationToken);
            if (OpportunityExist is not null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Account has related Opportunities !");
            }

            var ContactExist = await _context.Set<Contact>().Where(x => x.AccountId == request.Id).FirstOrDefaultAsync(cancellationToken);
            if (ContactExist is not null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Account has related Contacts !");
            }
        }

        public async Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            return false;
        }

    }
}
