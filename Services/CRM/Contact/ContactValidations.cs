using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;


namespace CRM.Contact
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Contact.Features.CreatingContact.V1;
    using CRM.Contact.Features.UpdatingContact.V1;
    using CRM.Contacts.Features.DeletingContact.V1;

    public interface IContactValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks.Task AddValidation(CreateContact r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateContact r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteContact r, CancellationToken cancellationToken);
    }

    public record ContactValidations : IContactValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ContactValidations> _logger;
        private readonly IMapper _mapper;
        public ContactValidations(ApplicationDbContext context, ILogger<ContactValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateContact request, CancellationToken cancellationToken)
        {
            //if (!request.Code.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Contact>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
            //    if (_Exists is not null)
            //        throw new BuildingBlocks.Exceptions.ConflictException($"Contact Code ({request.Code}) Already Exists ")
            //        { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"Contact Code ({request.Code}) Already Exists ") } } } };
            //}
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateContact request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            //if (!request.Code.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Contact>().Where(x => x.Code == request.Code
            //    //&& request.Id != x.Id

            //    ).FirstOrDefaultAsync(), cancellationToken).Item1;


            //    if (_Exists is not null)
            //    {
            //        if (_Exists.Id != request.Id)
            //        {
            //            throw new BuildingBlocks.Exceptions.ConflictException("Contact Code (" + request.Code + ") Already Exists")
            //            {
            //                Errors = new Dictionary<string, string[]>
            //        { { nameof( request.Code), new[] { ("Contact Code (" + request.Code + ") Already Exists") } } }
            //            };
            //        }


            //    }

            //}

            //var AccountExist = await _context.Set<CRM.Models.Account>().Where(x => x.Id == request.AccountId).AnyAsync();
            if (request.AccountId.HasValue)
            {
                var AccountExist = await _context.Set<CRM.Models.Account>().Where(x => x.Id == request.AccountId.Value).AnyAsync();
                if (!AccountExist)
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})")
                    {
                        Errors = new Dictionary<string, string[]>
            { { nameof( request.AccountId), new[] { ($"There is NO Account with this Id ({request.AccountId})") } } }
                    };
                }
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteContact request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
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
