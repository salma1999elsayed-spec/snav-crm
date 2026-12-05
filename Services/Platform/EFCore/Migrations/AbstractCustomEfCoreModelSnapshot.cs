using Microsoft.EntityFrameworkCore.Infrastructure;

namespace BuildingBlocks.EFCore.Migrations;

/// <summary>Base class the existing model snapshot derives from. Adds nothing to <see cref="ModelSnapshot"/>.</summary>
public abstract class AbstractCustomEfCoreModelSnapshot : ModelSnapshot
{
}
