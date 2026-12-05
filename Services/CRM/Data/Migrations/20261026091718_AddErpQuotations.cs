using System;
using BuildingBlocks.EFCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddErpQuotations : AbstractCustomEfCoreMigration
    {
        /// <inheritdoc />
        protected override  void InternalUp(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "Quote",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<Guid>(
                name: "AccountId",
                schema: "CRM",
                table: "Quote",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Quote",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "FromErp",
                schema: "CRM",
                table: "Quote",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<Guid>(
                name: "PriceBookId",
                schema: "CRM",
                table: "Quote",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Quote_AccountId",
                schema: "CRM",
                table: "Quote",
                column: "AccountId");

            migrationBuilder.AddForeignKey(
                name: "FK_Quote_Account_AccountId",
                schema: "CRM",
                table: "Quote",
                column: "AccountId",
                principalSchema: "CRM",
                principalTable: "Account",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override  void InternalDown(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Quote_Account_AccountId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropIndex(
                name: "IX_Quote_AccountId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "AccountId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "CurrencyCode",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "FromErp",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.DropColumn(
                name: "PriceBookId",
                schema: "CRM",
                table: "Quote");

            migrationBuilder.AlterColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "Quote",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
        }
    }
}
