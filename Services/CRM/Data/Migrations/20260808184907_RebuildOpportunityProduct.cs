using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class RebuildOpportunityProduct : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_OpportunityProduct_Opportunity_OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "Amount",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "ProductId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.AlterColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Description",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Discount",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "decimal(5,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddColumn<decimal>(
                name: "Quantity",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "TotalPrice",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "UnitPrice",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateIndex(
                name: "IX_OpportunityProduct_PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct",
                column: "PricebookEntryId");

            migrationBuilder.AddForeignKey(
                name: "FK_OpportunityProduct_Opportunity_OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct",
                column: "OpportunityId",
                principalSchema: "CRM",
                principalTable: "Opportunity",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_OpportunityProduct_PricebookEntry_PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct",
                column: "PricebookEntryId",
                principalSchema: "CRM",
                principalTable: "PricebookEntry",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_OpportunityProduct_Opportunity_OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropForeignKey(
                name: "FK_OpportunityProduct_PricebookEntry_PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropIndex(
                name: "IX_OpportunityProduct_PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "Description",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "Discount",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "PricebookEntryId",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "Quantity",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "TotalPrice",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.DropColumn(
                name: "UnitPrice",
                schema: "CRM",
                table: "OpportunityProduct");

            migrationBuilder.AlterColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<double>(
                name: "Amount",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProductId",
                schema: "CRM",
                table: "OpportunityProduct",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddForeignKey(
                name: "FK_OpportunityProduct_Opportunity_OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct",
                column: "OpportunityId",
                principalSchema: "CRM",
                principalTable: "Opportunity",
                principalColumn: "Id");
        }
    }
}
