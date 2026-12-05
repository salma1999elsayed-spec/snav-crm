

using CRM.Department.Features.CreatingDepartment.V1;
using CRM.Department.Features.UpdatingDepartment.V1;
using CRM.Department.Features.DeletingDepartment.V1;
using CRM.Data;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
using CRM.Shared;
using BuildingBlocks.CRM.StaticDetails.Shared;

namespace CRM.Department
{

    public interface IDepartmentValidations
    {
        System.Threading.Tasks.Task AddValidation(CreateDepartment r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateDepartment r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteDepartment r, CancellationToken cancellationToken);

    }
    public class DepartmentValidations : IDepartmentValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DepartmentValidations> _logger;
        private readonly IMapper _mapper;
        private readonly ICurrentTenantAndUserProvider _userProvider;
        private readonly IHelperMethod _helperMethod;

        public DepartmentValidations(ApplicationDbContext context, ILogger<DepartmentValidations> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider, IHelperMethod helperMethod)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _userProvider = userProvider;
            _helperMethod = helperMethod;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateDepartment request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Name))
            {
                var _Exists = (await _context.Set<Models.Department>().Where(x => x.Name == request.Name).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"The Data With Name ({request.Name}) is Already Exists")
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Name), new[] { ($"Section ({request.Name}) Already Exists ") } } } };
            }
            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (!string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Department when you linked with SNav");
            }

            if (!string.IsNullOrEmpty(request.ManagerUserId))
            {
                _helperMethod.CheckGuidAndThrowExiption(request.ManagerUserId!, nameof(request.ManagerUserId));
               
            }

        }


        public async System.Threading.Tasks.Task UpdateValidation(UpdateDepartment request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Models.Department>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with the ID: {request.Id}");
            }


            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (!string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Department when you linked with SNav");
            }

            if (!string.IsNullOrEmpty(request.Name))
            {
                var _Exists = (await _context.Set<Models.Department>().Where(x => x.Name == request.Name).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                {
                    if (_Exists.Id != request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("English Name (" + request.Name + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                            { { nameof( request.Name), new[] { ("English Name (" + request.Name + ") Already Exists") } } }
                        };
                    }
                }
            }

            if (request.ManagerUserId != Guid.Empty && request.ManagerUserId is not null)
            {

                if (!await _helperMethod.CheckExistenceAsync<UserManagement.Models.UserManagement>(request.ManagerUserId.Value))
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO User with this Id ({request.ManagerUserId})")
                    {
                        Errors = new Dictionary<string, string[]>
                { { nameof(request.ManagerUserId), new[] { ($"There is NO User with this Id ({request.ManagerUserId})") } } }
                    };
                }
            }


        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteDepartment request, CancellationToken cancellationToken)
        {
            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Department when you linked with SNav");
            }

        }
    }
}



