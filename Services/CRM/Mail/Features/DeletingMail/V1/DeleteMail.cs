using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Mail;
using CRM.Mail.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Mails.Features.DeletingMail.V1
{
    using CRM.Models;

    public record DeleteMail(Guid Id) : ICommand<MailResult>, IInternalCommand;


    public record MailDeletedDomainEvent : MailResult, IDomainEvent;

    public class DeleteMailValidator : AbstractValidator<DeleteMail>
    {
        public DeleteMailValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteMailHandler : ICommandHandler<DeleteMail, MailResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteMailHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IMailValidations _validations;
        public DeleteMailHandler(ApplicationDbContext context, ILogger<DeleteMailHandler> logger, IMapper mapper, IMailValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<MailResult> Handle(DeleteMail request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteMail), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Mail>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<MailDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<MailResult>(exist);
        }
    }
}
