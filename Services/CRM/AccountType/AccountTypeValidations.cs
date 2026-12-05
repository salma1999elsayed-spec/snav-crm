using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.AccountType
{
    using CRM.Models;
    using CRM.Data;
    using CRM.AccountType.Features.CreatingAccountType.V1;
    using CRM.AccountType.Features.UpdatingAccountType.V1;
    using CRM.AccountTypes.Features.DeletingAccountType.V1;

    public interface IAccountTypeValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateAccountType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateAccountType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteAccountType r, CancellationToken cancellationToken);
    }

    public record AccountTypeValidations : IAccountTypeValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<AccountTypeValidations> _logger;
        private readonly IMapper _mapper;
        public AccountTypeValidations(ApplicationDbContext context, ILogger<AccountTypeValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateAccountType request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<AccountType>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"AccountType Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"AccountType Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateAccountType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<AccountType>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<AccountType>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("AccountType Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("AccountType Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteAccountType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<AccountType>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
        }

        public async Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            return false;
        }

    }
}
