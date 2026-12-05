using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AccountFeedAndContractTerms : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "ActivatedDate",
                schema: "CRM",
                table: "Contract",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Description",
                schema: "CRM",
                table: "Contract",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AccountUpdates",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Content = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AccountUpdates", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AccountUpdates_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "FeedMentions",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CommentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    MentionedUserId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FeedMentions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FeedMentions_AccountUpdates_UpdateId",
                        column: x => x.UpdateId,
                        principalSchema: "CRM",
                        principalTable: "AccountUpdates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "UpdateComments",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CommentText = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UpdateComments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UpdateComments_AccountUpdates_UpdateId",
                        column: x => x.UpdateId,
                        principalSchema: "CRM",
                        principalTable: "AccountUpdates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Contract_ContractNumber",
                schema: "CRM",
                table: "Contract",
                column: "ContractNumber");

            migrationBuilder.CreateIndex(
                name: "IX_AccountUpdates_AccountId_CreatedAt",
                schema: "CRM",
                table: "AccountUpdates",
                columns: new[] { "AccountId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AccountUpdates_TenantId",
                schema: "CRM",
                table: "AccountUpdates",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_FeedMentions_MentionedUserId",
                schema: "CRM",
                table: "FeedMentions",
                column: "MentionedUserId");

            migrationBuilder.CreateIndex(
                name: "IX_FeedMentions_TenantId",
                schema: "CRM",
                table: "FeedMentions",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_FeedMentions_UpdateId",
                schema: "CRM",
                table: "FeedMentions",
                column: "UpdateId");

            migrationBuilder.CreateIndex(
                name: "IX_UpdateComments_TenantId",
                schema: "CRM",
                table: "UpdateComments",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_UpdateComments_UpdateId_CreatedAt",
                schema: "CRM",
                table: "UpdateComments",
                columns: new[] { "UpdateId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FeedMentions",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "UpdateComments",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "AccountUpdates",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Contract_ContractNumber",
                schema: "CRM",
                table: "Contract");

            migrationBuilder.DropColumn(
                name: "ActivatedDate",
                schema: "CRM",
                table: "Contract");

            migrationBuilder.DropColumn(
                name: "Description",
                schema: "CRM",
                table: "Contract");
        }
    }
}
