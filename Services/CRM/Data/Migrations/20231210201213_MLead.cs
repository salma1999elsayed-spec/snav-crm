using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class MLead : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Lead",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ArabicDescription = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: true),
                    ExpectedCloseDate = table.Column<DateTime>(type: "date", nullable: true),
                    Note = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    LeadSourceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeadStateId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CurrencyId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeadTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AssignTo = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Lead", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Lead_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Lead_LeadSource_LeadSourceId",
                        column: x => x.LeadSourceId,
                        principalSchema: "CRM",
                        principalTable: "LeadSource",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Lead_LeadState_LeadStateId",
                        column: x => x.LeadStateId,
                        principalSchema: "CRM",
                        principalTable: "LeadState",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Lead_LeadType_LeadTypeId",
                        column: x => x.LeadTypeId,
                        principalSchema: "CRM",
                        principalTable: "LeadType",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Lead_AccountId",
                schema: "CRM",
                table: "Lead",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Lead_LeadSourceId",
                schema: "CRM",
                table: "Lead",
                column: "LeadSourceId");

            migrationBuilder.CreateIndex(
                name: "IX_Lead_LeadStateId",
                schema: "CRM",
                table: "Lead",
                column: "LeadStateId");

            migrationBuilder.CreateIndex(
                name: "IX_Lead_LeadTypeId",
                schema: "CRM",
                table: "Lead",
                column: "LeadTypeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Lead",
                schema: "CRM");
        }
    }
}
