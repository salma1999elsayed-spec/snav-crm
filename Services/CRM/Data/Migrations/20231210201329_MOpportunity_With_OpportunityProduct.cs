using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class MOpportunity_With_OpportunityProduct : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Opportunity",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ArabicDescription = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ExpectedCloseDate = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Note = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SectorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AssignTo = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CurrencyId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityStageId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ClosedLostCase = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ClosedDate = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Opportunity", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Opportunity_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Opportunity_OpportunityStage_OpportunityStageId",
                        column: x => x.OpportunityStageId,
                        principalSchema: "CRM",
                        principalTable: "OpportunityStage",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Opportunity_OpportunityType_OpportunityTypeId",
                        column: x => x.OpportunityTypeId,
                        principalSchema: "CRM",
                        principalTable: "OpportunityType",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Opportunity_Sector_SectorId",
                        column: x => x.SectorId,
                        principalSchema: "CRM",
                        principalTable: "Sector",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "OpportunityProduct",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OpportunityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Amount = table.Column<double>(type: "float", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OpportunityProduct", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OpportunityProduct_Opportunity_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "CRM",
                        principalTable: "Opportunity",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_AccountId",
                schema: "CRM",
                table: "Opportunity",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_OpportunityStageId",
                schema: "CRM",
                table: "Opportunity",
                column: "OpportunityStageId");

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_OpportunityTypeId",
                schema: "CRM",
                table: "Opportunity",
                column: "OpportunityTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_SectorId",
                schema: "CRM",
                table: "Opportunity",
                column: "SectorId");

            migrationBuilder.CreateIndex(
                name: "IX_OpportunityProduct_OpportunityId",
                schema: "CRM",
                table: "OpportunityProduct",
                column: "OpportunityId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OpportunityProduct",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "Opportunity",
                schema: "CRM");
        }
    }
}
