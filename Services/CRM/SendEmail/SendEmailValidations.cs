

using CRM.SendEmail.Features.CreatingSendEmail.V1;
using CRM.Data;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;

namespace CRM.SendEmail
{

    public interface ISendEmailValidations
    {
        System.Threading.Tasks.Task AddValidation(CreateSendEmail r, CancellationToken cancellationToken);

    }
    public class SendEmailValidations : ISendEmailValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<SendEmailValidations> _logger;
        private readonly IMapper _mapper;
        private readonly ICurrentTenantAndUserProvider _userProvider;

        public SendEmailValidations(ApplicationDbContext context, ILogger<SendEmailValidations> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _userProvider = userProvider;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateSendEmail request, CancellationToken cancellationToken)
        {
           
        }


    }
}



