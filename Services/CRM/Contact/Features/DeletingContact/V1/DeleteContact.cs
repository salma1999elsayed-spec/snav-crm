using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Contact;
using CRM.Contact.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Contacts.Features.DeletingContact.V1
{
    using CRM.Models;

    public record DeleteContact(Guid Id) : ICommand<ContactResult>, IInternalCommand;


    public record ContactDeletedDomainEvent : ContactResult, IDomainEvent;

    public class DeleteContactValidator : AbstractValidator<DeleteContact>
    {
        public DeleteContactValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    public class DeleteContactHandler : ICommandHandler<DeleteContact, ContactResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteContactHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IContactValidations _validations;
        public DeleteContactHandler(ApplicationDbContext context, ILogger<DeleteContactHandler> logger, IMapper mapper, IContactValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ContactResult> Handle(DeleteContact request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteContact), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            // Open cases and opportunities need the contact: the user is told to reassign them first.
            // Everything else lets go of it (ContactDeletion), so the database takes the delete.
            await CRM.Contact.ContactDeletion.EnsureCanDeleteAsync(_context, exist.Id, cancellationToken);
            await CRM.Contact.ContactDeletion.ReleaseAsync(_context, exist.Id, cancellationToken);
            _context.Remove(exist);
            try
            {
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Microsoft.EntityFrameworkCore.DbUpdateException ex)
            {
                // A link not let go of above: said in words, not as the database's inner error.
                _logger.LogWarning(ex, "Contact {ContactId} could not be deleted", exist.Id);
                throw new BuildingBlocks.Exceptions.ConflictException(
                    "Cannot delete this contact because other records are still linked to it. Please reassign or remove the linked records first.");
            }
            var entry = exist;
            var _event = _mapper.Map<ContactDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ContactResult>(exist);
        }
    }
}
