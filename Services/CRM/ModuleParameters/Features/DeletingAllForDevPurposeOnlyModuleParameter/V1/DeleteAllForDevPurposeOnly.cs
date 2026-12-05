using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using CRM.ModuleParameters.Models;

namespace CRM.ModuleParameters.Features.DeletingModuleParameter.V1
{
    public record DeleteAllForDevPurposeOnlyModuleParameter : ICommand<bool>, IInternalCommand;
    public class DeleteAllForDevPurposeOnlyModuleParameterValidator : AbstractValidator<DeleteAllForDevPurposeOnlyModuleParameter>
    {
        public DeleteAllForDevPurposeOnlyModuleParameterValidator()
        {
        }
    }

    public class DeleteAllForDevPurposeOnlyModuleParameterHandler : ICommandHandler<DeleteAllForDevPurposeOnlyModuleParameter, bool>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteAllForDevPurposeOnlyModuleParameterHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IModuleParameterValidations _validations;

        public DeleteAllForDevPurposeOnlyModuleParameterHandler(ApplicationDbContext context, ILogger<DeleteAllForDevPurposeOnlyModuleParameterHandler> logger, IMapper mapper, IModuleParameterValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<bool> Handle(DeleteAllForDevPurposeOnlyModuleParameter request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteAllForDevPurposeOnlyModuleParameter), request);

            var listFromDb = await _context.Set<ModuleParameter>().ToListAsync();

            _context.RemoveRange(listFromDb);
            await _context.SaveChangesAsync();

            return true;
        }
    }
}
