

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.CRM.StaticDetails.Shared;

namespace CRM.UserManagement.Features.DeletingAllUserManagement.V1
{
    public record DeleteAllManagement() : ICommand<UserManagementResult>, IInternalCommand;

    public record UserManagementDeletedDomainEvent : UserManagementResult, IDomainEvent;

    public class DeleteAllManagementValidator : AbstractValidator<DeleteAllManagement>
    {
        public DeleteAllManagementValidator()
        {
            

        }
    }

    public class DeleteAllManagementHandler : ICommandHandler<DeleteAllManagement, UserManagementResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteAllManagementHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IUserManagementValidations _validations;
        public DeleteAllManagementHandler(ApplicationDbContext context, ILogger<DeleteAllManagementHandler> logger, IMapper mapper, IUserManagementValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }
        public async Task<UserManagementResult> Handle(DeleteAllManagement request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteAllManagement), request);
            Guard.Against.Null(request, nameof(request));
            var users = await _context.Set<Models.UserManagement>().ToListAsync(cancellationToken);
            var depts = await _context.Set<Department.Models.Department>().ToListAsync(cancellationToken);
           

          

            _context.RemoveRange(users);
            _context.RemoveRange(depts);
            //Update the module parametrs to true to confirm this company is has been synced and has SNav company
            var isLinkd = await CRM.ModuleParameters.WellKnownModuleParameters.WithIdOrAlias(_context.Set<ModuleParameters.Models.ModuleParameter>(), SdModuleParameterId.IsLinkedWithSNavCompany.String_To_guid()).FirstOrDefaultAsync(cancellationToken);
            if (isLinkd != null)
            {
                isLinkd.Value = "false";

            }
            await _context.SaveChangesAsync(cancellationToken);

            return new();
        }
    }
}



