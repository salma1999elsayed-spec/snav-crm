using CRM.ModuleParameters.Features.CreatingModuleParameter.V1;
using CRM.ModuleParameters.Features.UpdatingModuleParameter.V1;
using CRM.ModuleParameters.Models;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
using CRM.ModuleParameters.Features.DeletingModuleParameter.V1;

namespace CRM.ModuleParameters
{
    public interface IModuleParameterValidations
    {
        System.Threading.Tasks.Task CreateValidation(CreateModuleParameter r, CancellationToken cancellationToken);
        Task<ModuleParameter> DeleteValidation(DeleteModuleParameter r, CancellationToken cancellationToken);
        Task<ModuleParameter> UpdateValidation(UpdateModuleParameter r, CancellationToken cancellationToken);
    }

    public record ModuleParameterValidations : IModuleParameterValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ModuleParameterValidations> _logger;
        private readonly IMapper _mapper;

        public ModuleParameterValidations(ApplicationDbContext context, ILogger<ModuleParameterValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async System.Threading.Tasks.Task CreateValidation(CreateModuleParameter request, CancellationToken cancellationToken)
        {
            var recordFromDb = 
                await _context.Set<ModuleParameter>()
                .FirstOrDefaultAsync(x => x.Name == request.Name);

            if (recordFromDb is not null)
            {
                throw new BuildingBlocks.Exceptions.ConflictException(
                    $"A record with the same name '{request.Name}' already exists.");
            }

            if ((request.ValueType == ValueTypeModel.Percentage 
                    || request.ValueType == ValueTypeModel.Number)
                    && !double.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be numeric");
            }

            if (request.ValueType == ValueTypeModel.Date
                    && !DateTime.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be datetime");
            }

            if (request.ValueType == ValueTypeModel.Boolean
                    && !bool.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be boolean");
            }

        }

        public async Task<ModuleParameter> DeleteValidation(DeleteModuleParameter r, CancellationToken cancellationToken)
        {
            var recordFromDb = 
                await _context.Set<ModuleParameter>().FirstOrDefaultAsync(x => x.Id == r.Id);

            if (recordFromDb is null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException(
                    $"No record was found with the ID: {r.Id}");
            }

            if (recordFromDb.IsModifiable != null && recordFromDb.IsModifiable == false)
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"This record cannot be deleted.");
            }

            return recordFromDb;
        }

        public async Task<ModuleParameter> UpdateValidation(UpdateModuleParameter request, CancellationToken cancellationToken)
        {
            var recordFromDbMatchName =
                await _context.Set<ModuleParameter>().FirstOrDefaultAsync(x => x.Name == request.Name && x.Id != request.Id);

            if (recordFromDbMatchName is not null)
            {
                throw new BuildingBlocks.Exceptions.ConflictException(
                    $"A record with the same name '{request.Name}' already exists.");
            }

            var recordFromDbMatchId = 
                (await _context.Set<ModuleParameter>().FirstOrDefaultAsync(x => x.Id == request.Id))
                ?? throw new BuildingBlocks.Exceptions.NotFoundException(
                    $"No record was found with the ID: {request.Id}");

            if ((request.ValueType == ValueTypeModel.Percentage
                    || request.ValueType == ValueTypeModel.Number)
                    && !double.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be numeric");
            }

            if (request.ValueType == ValueTypeModel.Date
                    && !DateTime.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be datetime");
            }

            if (request.ValueType == ValueTypeModel.Boolean
                    && !bool.TryParse(request.Value, out _))
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"Based on the type you sepecifed {request.ValueType.ToString()}, " +
                    $"The value type should be boolean");
            }

            if (recordFromDbMatchId.IsModifiable != null 
                && recordFromDbMatchId.IsModifiable == false
                && (
                    recordFromDbMatchId.Name != request.Name
                    || recordFromDbMatchId.ValueType != request.ValueType
                    )
                )
            {
                throw new BuildingBlocks.Exceptions.ValidationException(
                    $"You cannot update the fields '{nameof(recordFromDbMatchId.Name)}' or " +
                    $"'{nameof(recordFromDbMatchId.ValueType)}' of this record.");
            }

            return recordFromDbMatchId;
        }

    }
}
