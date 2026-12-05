using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.Mail
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Mail.Features.CreatingMail.V1;
    using CRM.Mail.Features.UpdatingMail.V1;
    using CRM.Mails.Features.DeletingMail.V1;

    public interface IMailValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateMail r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateMail r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteMail r, CancellationToken cancellationToken);
    }

    public record MailValidations : IMailValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<MailValidations> _logger;
        private readonly IMapper _mapper;
        public MailValidations(ApplicationDbContext context, ILogger<MailValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateMail request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Subject))
            {
                var _Exists = (await _context.Set<Mail>().Where(x => x.Id == request.Id).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"Mail Code ({request.Subject}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Subject), new[] { ($"Mail Code ({request.Subject}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateMail request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Subject))
            {
                var _Exists = (await _context.Set<Mail>().Where(x => x.Id == request.Id 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("Mail Code (" + request.Subject + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Subject), new[] { ("Mail Code (" + request.Subject     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteMail request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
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
