

using CRM.UserManagement.Features.CreatingUserManagement.V1;
using CRM.UserManagement.Features.UpdatingUserManagement.V1;
using CRM.UserManagement.Features.DeletingUserManagement.V1;
using CRM.Data;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Index.HPRtree;
using CRM.Shared;
using BuildingBlocks.CRM.StaticDetails.Shared;
using Microsoft.IdentityModel.Tokens;

namespace CRM.UserManagement
{

    public interface IUserManagementValidations
    {
        System.Threading.Tasks.Task AddValidation(CreateUserManagement r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateUserManagement r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteUserManagement r, CancellationToken cancellationToken);

    }
    public class UserManagementValidations : IUserManagementValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<UserManagementValidations> _logger;
        private readonly IMapper _mapper;
        private readonly ICurrentTenantAndUserProvider _userProvider;
        private readonly IHelperMethod _helperMethod;

        public UserManagementValidations(ApplicationDbContext context, ILogger<UserManagementValidations> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider, IHelperMethod helperMethod)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _userProvider = userProvider;
            _helperMethod = helperMethod;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateUserManagement request, CancellationToken cancellationToken)
        {
            //check if the user is already exist
            if (await _helperMethod.CheckExistenceAsync<Models.UserManagement>(request.UserId!.String_To_guid()))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"This User Is already Added with id ({request.UserId})")
                {
                    Errors = new Dictionary<string, string[]>
                     { { nameof(request.ManagerUserId), new[] { ($"This User Is already Added with id ({request.UserId})") } } }
                };
            }

            // Check if the the system linked with SNav Company
            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (!string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Users when you linked with SNav");
            }

            // Check about Guid
            _helperMethod.CheckGuidAndThrowExiption(request.UserId!, nameof(request.UserId));


            // Check the department id is exist
            if (!string.IsNullOrEmpty(request.DepartmentId))
            {
                _helperMethod.CheckGuidAndThrowExiption(request.DepartmentId, nameof(request.DepartmentId));
                if (!await _helperMethod.CheckExistenceAsync<Department.Models.Department>(request.DepartmentId!.String_To_guid()))
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Department with this Id ({request.DepartmentId})")
                    {
                        Errors = new Dictionary<string, string[]>
                     { { nameof(request.ManagerUserId), new[] { ($"There is NO Department with this Id ({request.DepartmentId})") } } }
                    };
                }
            }

            //check the user manager id is exist
            if (!string.IsNullOrEmpty(request.ManagerUserId))
            {
                _helperMethod.CheckGuidAndThrowExiption(request.ManagerUserId!, nameof(request.ManagerUserId));
                if (!await _helperMethod.CheckExistenceAsync<Models.UserManagement>(request.ManagerUserId!.String_To_guid()))
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Manager User with this Id ({request.ManagerUserId})")
                    {
                        Errors = new Dictionary<string, string[]>
     { { nameof(request.ManagerUserId), new[] { ($"There is NO Manager User with this Id ({request.ManagerUserId})") } } }
                    };
                }
            }

          
        }


        public async System.Threading.Tasks.Task UpdateValidation(UpdateUserManagement request, CancellationToken cancellationToken)
        {
            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (!string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Users when you linked with SNav");
            }

            _helperMethod.CheckGuidAndThrowExiption(request.UserId!, nameof(request.UserId));
            if (request.DepartmentId != Guid.Empty && request.DepartmentId is not null)
            {
                if (!await _helperMethod.CheckExistenceAsync<Department.Models.Department>(request.DepartmentId.Value))
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Department with this Id ({request.DepartmentId})")
                    {
                        Errors = new Dictionary<string, string[]>
                     { { nameof(request.ManagerUserId), new[] { ($"There is NO Department with this Id ({request.DepartmentId})") } } }
                    };
                }
            }

            if (!string.IsNullOrEmpty(request.ManagerUserId))
            {
                _helperMethod.CheckGuidAndThrowExiption(request.ManagerUserId!, nameof(request.ManagerUserId));
                if (!await _helperMethod.CheckExistenceAsync<Models.UserManagement>(request.ManagerUserId!.String_To_guid()))
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Department with this Id ({request.ManagerUserId})")
                    {
                        Errors = new Dictionary<string, string[]>
                     { { nameof(request.ManagerUserId), new[] { ($"There is NO Department with this Id ({request.ManagerUserId})") } } }
                    };
                }
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteUserManagement request, CancellationToken cancellationToken)
        {
            string IsLinked = await _helperMethod.GetModuleParameterValueAsync(SdModuleParameterId.IsLinkedWithSNavCompany) ?? "";

            if (string.IsNullOrEmpty(IsLinked) && bool.Parse(IsLinked))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"You Can Not Add Or Modify Users when you linked with SNav");
            }

        }
    }
}



