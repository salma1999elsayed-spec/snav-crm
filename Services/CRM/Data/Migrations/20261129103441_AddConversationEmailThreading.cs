using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddConversationEmailThreading : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LastInboundExternalId",
                schema: "CRM",
                table: "Conversation",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            // Existing conversations: the provider id of the customer's latest message.
            migrationBuilder.Sql(@"UPDATE c SET LastInboundExternalId = m.ExternalMessageId
 FROM CRM.Conversation c
 CROSS APPLY (SELECT TOP 1 ExternalMessageId FROM CRM.ConversationMessage
              WHERE ConversationId = c.Id AND Direction = 'Inbound' AND ExternalMessageId IS NOT NULL
              ORDER BY CreatedAt DESC) m;");

            migrationBuilder.AddColumn<string>(
                name: "Subject",
                schema: "CRM",
                table: "Conversation",
                type: "nvarchar(300)",
                maxLength: 300,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LastInboundExternalId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropColumn(
                name: "Subject",
                schema: "CRM",
                table: "Conversation");
        }
    }
}
