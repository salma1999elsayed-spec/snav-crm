using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Account;
using CRM.Account.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Accounts.Features.DeletingAccount.V1
{
    using CRM.Models;

    public record DeleteAccount(Guid Id) : ICommand<AccountResult>, IInternalCommand;


    public record AccountDeletedDomainEvent : AccountResult, IDomainEvent;

    public class DeleteAccountValidator : AbstractValidator<DeleteAccount>
    {
        public DeleteAccountValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteAccountHandler : ICommandHandler<DeleteAccount, AccountResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteAccountHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IAccountValidations _validations;
        public DeleteAccountHandler(ApplicationDbContext context, ILogger<DeleteAccountHandler> logger, IMapper mapper, IAccountValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<AccountResult> Handle(DeleteAccount request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteAccount), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Account>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            await _validations.DeleteValidation(request, cancellationToken);

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<AccountDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<AccountResult>(exist);
        }
    }
}
