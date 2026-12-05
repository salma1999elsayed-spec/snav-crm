using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddInstagramConnectedRoute : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "ChannelType", "ExternalAccountId" },
                unique: true,
                filter: "[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp', 'Instagram')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "ChannelType", "ExternalAccountId" },
                unique: true,
                filter: "[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp')");
        }
    }
}
