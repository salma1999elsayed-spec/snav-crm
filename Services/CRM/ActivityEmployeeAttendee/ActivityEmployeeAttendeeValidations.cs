using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;


namespace CRM.ActivityEmployeeAttendee
{
    using CRM.Models;
    using CRM.Data;
    using CRM.ActivityEmployeeAttendee.Features.CreatingActivityEmployeeAttendee.V1;
    using CRM.ActivityEmployeeAttendee.Features.UpdatingActivityEmployeeAttendee.V1;
    using CRM.ActivityEmployeeAttendees.Features.DeletingActivityEmployeeAttendee.V1;

    public interface IActivityEmployeeAttendeeValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        //System.Threading.Tasks.Task AddValidation(CreateActivityEmployeeAttendee r, CancellationToken cancellationToken);
        //System.Threading.Tasks.Task UpdateValidation(UpdateActivityEmployeeAttendee r, CancellationToken cancellationToken);
        //System.Threading.Tasks.Task DeleteValidation(DeleteActivityEmployeeAttendee r, CancellationToken cancellationToken);
    }

    public record ActivityEmployeeAttendeeValidations : IActivityEmployeeAttendeeValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ActivityEmployeeAttendeeValidations> _logger;
        private readonly IMapper _mapper;
        public ActivityEmployeeAttendeeValidations(ApplicationDbContext context, ILogger<ActivityEmployeeAttendeeValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        //public async System.Threading.Tasks.Task AddValidation(CreateActivityEmployeeAttendee request, CancellationToken cancellationToken)
        //{
        //    if (!request.Description.IsNullOrEmpty())
        //    {
        //        var _Exists = (await _context.Set<ActivityEmployeeAttendee>()
        //            //.Where(x => x.Code == request.Code)
        //            .FirstOrDefaultAsync(), cancellationToken).Item1;
        //        if (_Exists is not null)
        //            throw new BuildingBlocks.Exceptions.ConflictException($"ActivityEmployeeAttendee Code ({request.Code}) Already Exists ")
        //            { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"ActivityEmployeeAttendee Code ({request.Code}) Already Exists ") } } } };
        //    }
        //}

        //public async System.Threading.Tasks.Task UpdateValidation(UpdateActivityEmployeeAttendee request, CancellationToken cancellationToken)
        //{
        //    var exist = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id, cancellationToken);
        //    if (exist is null)
        //    {
        //        throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        //    }

        //    if (!request.Description.IsNullOrEmpty())
        //    {
        //        var _Exists = (await _context.Set<ActivityEmployeeAttendee>().Where(x => x.UserId == request.Code
        //        //&& request.Id != x.Id

        //        ).FirstOrDefaultAsync(), cancellationToken).Item1;


        //        if (_Exists is not null)
        //        {
        //            if (_Exists.Id != request.Id)
        //            {
        //                throw new BuildingBlocks.Exceptions.ConflictException("ActivityEmployeeAttendee Code (" + request.Code + ") Already Exists")
        //                {
        //                    Errors = new Dictionary<string, string[]>
        //            { { nameof( request.Description), new[] { ("ActivityEmployeeAttendee Code (" + request.Code     + ") Already Exists") } } }
        //                };
        //            }


        //        }

        //    }
        //}

        //public async System.Threading.Tasks.Task DeleteValidation(DeleteActivityEmployeeAttendee request, CancellationToken cancellationToken)
        //{
        //    var exist = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id, cancellationToken);
        //    if (exist is null)
        //    {
        //        throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        //    }
        //}

        public async Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            return false;
        }

    }
}
