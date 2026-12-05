using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunityStateTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "OpportunityStateId",
                schema: "CRM",
                table: "Opportunity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OpportunityState",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpportunityState", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_OpportunityStateId",
                schema: "CRM",
                table: "Opportunity",
                column: "OpportunityStateId");

            migrationBuilder.CreateIndex(
                name: "IX_OpportunityState_TenantId",
                schema: "CRM",
                table: "OpportunityState",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Opportunity_OpportunityState_OpportunityStateId",
                schema: "CRM",
                table: "Opportunity",
                column: "OpportunityStateId",
                principalSchema: "CRM",
                principalTable: "OpportunityState",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Opportunity_OpportunityState_OpportunityStateId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropTable(
                name: "OpportunityState",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Opportunity_OpportunityStateId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "OpportunityStateId",
                schema: "CRM",
                table: "Opportunity");
        }
    }
}
