using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpIdToContact : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ErpId",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Contact_ErpId",
                schema: "CRM",
                table: "Contact",
                column: "ErpId",
                unique: true,
                filter: "[ErpId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Contact_ErpId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "ErpId",
                schema: "CRM",
                table: "Contact");
        }
    }
}
