using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class RemoveWeatherForecast : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            // Starter-kit leftover. Databases created after 20231210194217_MAccountType stopped creating it
            // don't have the table, and dbo.WeatherForecast in a shared database belongs to another service.
            migrationBuilder.Sql("IF OBJECT_ID(N'[CRM].[WeatherForecast]', N'U') IS NOT NULL DROP TABLE [CRM].[WeatherForecast];");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "WeatherForecast",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    Date = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    Summary = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TemperatureC = table.Column<int>(type: "int", nullable: false),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WeatherForecast", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WeatherForecast_TenantId",
                schema: "CRM",
                table: "WeatherForecast",
                column: "TenantId");
        }
    }
}
