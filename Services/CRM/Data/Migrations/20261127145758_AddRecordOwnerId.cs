using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddRecordOwnerId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                schema: "CRM",
                table: "Opportunity",
                type: "nvarchar(250)",
                maxLength: 250,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                schema: "CRM",
                table: "Lead",
                type: "nvarchar(250)",
                maxLength: 250,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                schema: "CRM",
                table: "Contact",
                type: "nvarchar(250)",
                maxLength: 250,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                schema: "CRM",
                table: "Account",
                type: "nvarchar(250)",
                maxLength: 250,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_OwnerId",
                schema: "CRM",
                table: "Opportunity",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_Lead_OwnerId",
                schema: "CRM",
                table: "Lead",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_Contact_OwnerId",
                schema: "CRM",
                table: "Contact",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_Account_OwnerId",
                schema: "CRM",
                table: "Account",
                column: "OwnerId");

            // Existing records belong to their creator. A creator that is no real user (null, empty, "0" = system or
            // seed, the empty GUID) leaves the record unowned (NULL), which only admins see, as before.
            foreach (var table in new[] { "Account", "Contact", "Lead", "Opportunity" })
            {
                migrationBuilder.Sql($"""
                    UPDATE [CRM].[{table}]
                    SET [OwnerId] = CASE
                        WHEN [CreatedBy] IS NULL
                          OR LTRIM(RTRIM([CreatedBy])) IN (N'', N'0', N'00000000-0000-0000-0000-000000000000')
                        THEN NULL
                        ELSE LTRIM(RTRIM([CreatedBy]))
                    END
                    WHERE [OwnerId] IS NULL;
                    """);
            }
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Opportunity_OwnerId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropIndex(
                name: "IX_Lead_OwnerId",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropIndex(
                name: "IX_Contact_OwnerId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropIndex(
                name: "IX_Account_OwnerId",
                schema: "CRM",
                table: "Account");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                schema: "CRM",
                table: "Opportunity");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                schema: "CRM",
                table: "Contact");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                schema: "CRM",
                table: "Account");
        }
    }
}
