

using CRM.Meeting.Features.CreatingMeeting.V1;
using CRM.Meeting.Features.UpdatingMeeting.V1;
using CRM.Meeting.Features.DeletingMeeting.V1;
using CRM.Data;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;

namespace CRM.Meeting
{

    public interface IMeetingValidations
    {
        System.Threading.Tasks.Task AddValidation(CreateMeeting r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateMeeting r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteMeeting r, CancellationToken cancellationToken);

    }
    public class MeetingValidations : IMeetingValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<MeetingValidations> _logger;
        private readonly IMapper _mapper;
        private readonly ICurrentTenantAndUserProvider _userProvider;

        public MeetingValidations(ApplicationDbContext context, ILogger<MeetingValidations> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _userProvider = userProvider;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateMeeting request, CancellationToken cancellationToken)
        {
            if (request.From > request.To)
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"The End Date Can not be before the start date ")
                { Errors = new Dictionary<string, string[]> { { nameof(request.From), new[] { ($"The End Date Can not be before the start date ") } } } };
            }

            var contact = await _context.Set<CRM.Models.Contact>().Where(x=>x.Id == request.ContactId).AnyAsync();
            if (!contact) 
            {
                throw new BuildingBlocks.Exceptions.NotFoundException($"Contact not found for ID: {request.ContactId}");
            }
        }


        public async System.Threading.Tasks.Task UpdateValidation(UpdateMeeting request, CancellationToken cancellationToken)
        {
            if (request.From > request.To)
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"The End Date Can not be before the start date ")
                { Errors = new Dictionary<string, string[]> { { nameof(request.From), new[] { ($"The End Date Can not be before the start date ") } } } };
            }
            var contact = await _context.Set<CRM.Models.Contact>().Where(x => x.Id == request.ContactId).AnyAsync();
            if (!contact)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException($"Contact not found for ID: {request.ContactId}");
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteMeeting request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Models.Meeting>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with id({request.Id}) !");
            }

            if (exist.From < DateTime.UtcNow)
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"the meeting is already done ");
            }
        }
    }
}



