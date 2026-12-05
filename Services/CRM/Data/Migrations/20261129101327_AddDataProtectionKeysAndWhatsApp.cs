using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddDataProtectionKeysAndWhatsApp : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "LastInboundAt",
                schema: "CRM",
                table: "Conversation",
                type: "datetime2",
                nullable: true);

            // Existing conversations: the customer's last message so far.
            migrationBuilder.Sql(@"UPDATE c SET LastInboundAt = m.LastAt
FROM CRM.Conversation c
JOIN (SELECT ConversationId, MAX(CreatedAt) AS LastAt FROM CRM.ConversationMessage
      WHERE Direction = 'Inbound' GROUP BY ConversationId) m ON m.ConversationId = c.Id;");

            migrationBuilder.CreateTable(
                name: "DataProtectionKeys",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    FriendlyName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Xml = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "ChannelType", "ExternalAccountId" },
                unique: true,
                filter: "[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DataProtectionKeys",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.DropColumn(
                name: "LastInboundAt",
                schema: "CRM",
                table: "Conversation");
        }
    }
}
