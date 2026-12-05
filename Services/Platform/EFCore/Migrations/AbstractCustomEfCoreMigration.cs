using Microsoft.EntityFrameworkCore.Migrations;

namespace BuildingBlocks.EFCore.Migrations;

/// <summary>Base for hand-written migrations: implement <see cref="InternalUp"/> and <see cref="InternalDown"/>.</summary>
public abstract class AbstractCustomEfCoreMigration : Migration
{
    protected abstract void InternalUp(MigrationBuilder migrationBuilder);

    protected abstract void InternalDown(MigrationBuilder migrationBuilder);

    protected sealed override void Up(MigrationBuilder migrationBuilder) => InternalUp(migrationBuilder);

    protected sealed override void Down(MigrationBuilder migrationBuilder) => InternalDown(migrationBuilder);
}
