using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Activity;
using CRM.Activity.Features;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.Activitys.Features.DeletingActivity.V1
{
    using CRM.Models;

    public record DeleteActivity(Guid Id) : ICommand<ActivityResult>, IInternalCommand;


    public record ActivityDeletedDomainEvent : ActivityResult, IDomainEvent;

    public class DeleteActivityValidator : AbstractValidator<DeleteActivity>
    {
        public DeleteActivityValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteActivityHandler : ICommandHandler<DeleteActivity, ActivityResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteActivityHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IActivityValidations _validations;
        private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
        public DeleteActivityHandler(ApplicationDbContext context, ILogger<DeleteActivityHandler> logger, IMapper mapper, IActivityValidations validations,
            BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
            _userProvider = userProvider;
        }

        public async Task<ActivityResult> Handle(DeleteActivity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteActivity), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Activity>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
            CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, null, exist.CreatedBy, "delete this meeting");

            // The attendee links, its tasks and its attachments had no cascade, so the database refused
            // to delete a meeting anyone was invited to or anything was filed under.
            await CRM.Task.ActivityDeletion.UnlinkMeetingAsync(_context, request.Id, cancellationToken);

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<ActivityDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ActivityResult>(exist);
        }
    }
}
