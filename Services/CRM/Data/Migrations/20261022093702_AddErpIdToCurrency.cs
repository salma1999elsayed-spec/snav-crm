using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpIdToCurrency : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Currency",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Currency_ErpId",
                schema: "CRM",
                table: "Currency",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Currency_ErpId",
                schema: "CRM",
                table: "Currency");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Currency");
        }
    }
}
