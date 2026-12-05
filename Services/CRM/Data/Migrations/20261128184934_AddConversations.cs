using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddConversations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ChannelAccount",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ChannelType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ExternalAccountId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Credentials = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    LastHealthCheckAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastError = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    FirstResponseSlaMinutes = table.Column<int>(type: "int", nullable: false, defaultValue: 15),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ChannelAccount", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Conversation",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ChannelAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExternalThreadId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CustomerHandle = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: false),
                    CustomerDisplayName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    OwnerId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    LeadId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ContactId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LastMessageAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastMessagePreview = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    FirstInboundAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    FirstResponseDueAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    FirstResponseAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    IsSlaBreached = table.Column<bool>(type: "bit", nullable: false),
                    UnreadCount = table.Column<int>(type: "int", nullable: false),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Conversation", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Conversation_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Conversation_ChannelAccount_ChannelAccountId",
                        column: x => x.ChannelAccountId,
                        principalSchema: "CRM",
                        principalTable: "ChannelAccount",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Conversation_Contact_ContactId",
                        column: x => x.ContactId,
                        principalSchema: "CRM",
                        principalTable: "Contact",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Conversation_Lead_LeadId",
                        column: x => x.LeadId,
                        principalSchema: "CRM",
                        principalTable: "Lead",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Conversation_Opportunity_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "CRM",
                        principalTable: "Opportunity",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ConversationMessage",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ConversationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ChannelAccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Direction = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ExternalMessageId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Body = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SenderHandle = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: true),
                    SenderName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    AuthorUserId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    DeliveryStatus = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ErrorMessage = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ConversationMessage", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ConversationMessage_ChannelAccount_ChannelAccountId",
                        column: x => x.ChannelAccountId,
                        principalSchema: "CRM",
                        principalTable: "ChannelAccount",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ConversationMessage_Conversation_ConversationId",
                        column: x => x.ConversationId,
                        principalSchema: "CRM",
                        principalTable: "Conversation",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ChannelAccount_TenantId",
                schema: "CRM",
                table: "ChannelAccount",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_ChannelAccount_TenantId_ChannelType",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "TenantId", "ChannelType" });

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_AccountId",
                schema: "CRM",
                table: "Conversation",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_ChannelAccountId",
                schema: "CRM",
                table: "Conversation",
                column: "ChannelAccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_ContactId",
                schema: "CRM",
                table: "Conversation",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_LeadId",
                schema: "CRM",
                table: "Conversation",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_OpportunityId",
                schema: "CRM",
                table: "Conversation",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_TenantId",
                schema: "CRM",
                table: "Conversation",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_TenantId_FirstResponseDueAt_Waiting",
                schema: "CRM",
                table: "Conversation",
                columns: new[] { "TenantId", "FirstResponseDueAt" },
                filter: "[FirstResponseAt] IS NULL AND [IsSlaBreached] = 0");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_TenantId_OwnerId",
                schema: "CRM",
                table: "Conversation",
                columns: new[] { "TenantId", "OwnerId" });

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_TenantId_Status_LastMessageAt",
                schema: "CRM",
                table: "Conversation",
                columns: new[] { "TenantId", "Status", "LastMessageAt" });

            migrationBuilder.CreateIndex(
                name: "UX_Conversation_TenantId_ChannelAccountId_ExternalThreadId",
                schema: "CRM",
                table: "Conversation",
                columns: new[] { "TenantId", "ChannelAccountId", "ExternalThreadId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_ChannelAccountId",
                schema: "CRM",
                table: "ConversationMessage",
                column: "ChannelAccountId");

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_ConversationId",
                schema: "CRM",
                table: "ConversationMessage",
                column: "ConversationId");

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_TenantId",
                schema: "CRM",
                table: "ConversationMessage",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_TenantId_ConversationId_CreatedAt",
                schema: "CRM",
                table: "ConversationMessage",
                columns: new[] { "TenantId", "ConversationId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_TenantId_Queued",
                schema: "CRM",
                table: "ConversationMessage",
                columns: new[] { "TenantId", "DeliveryStatus" },
                filter: "[DeliveryStatus] = 'Queued'");

            migrationBuilder.CreateIndex(
                name: "UX_ConversationMessage_TenantId_ChannelAccountId_ExternalMessageId",
                schema: "CRM",
                table: "ConversationMessage",
                columns: new[] { "TenantId", "ChannelAccountId", "ExternalMessageId" },
                unique: true,
                filter: "[ExternalMessageId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ConversationMessage",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "Conversation",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "ChannelAccount",
                schema: "CRM");
        }
    }
}
