using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLabelAndLabelAssignment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Label",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Color = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Label", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LabelAssignment",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LabelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeadId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ContactId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LabelAssignment", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LabelAssignment_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_LabelAssignment_Contact_ContactId",
                        column: x => x.ContactId,
                        principalSchema: "CRM",
                        principalTable: "Contact",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_LabelAssignment_Label_LabelId",
                        column: x => x.LabelId,
                        principalSchema: "CRM",
                        principalTable: "Label",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_LabelAssignment_Lead_LeadId",
                        column: x => x.LeadId,
                        principalSchema: "CRM",
                        principalTable: "Lead",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_LabelAssignment_Opportunity_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "CRM",
                        principalTable: "Opportunity",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Label_TenantId",
                schema: "CRM",
                table: "Label",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_AccountId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_ContactId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_LabelId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "LabelId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_LeadId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_OpportunityId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_LabelAssignment_TenantId",
                schema: "CRM",
                table: "LabelAssignment",
                column: "TenantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "LabelAssignment",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "Label",
                schema: "CRM");
        }
    }
}
