using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOpportunityPrimaryCampaign : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "PrimaryCampaignId",
                schema: "CRM",
                table: "Opportunity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Opportunity_PrimaryCampaignId",
                schema: "CRM",
                table: "Opportunity",
                column: "PrimaryCampaignId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(name: "IX_Opportunity_PrimaryCampaignId", schema: "CRM", table: "Opportunity");
            migrationBuilder.DropColumn(name: "PrimaryCampaignId", schema: "CRM", table: "Opportunity");
        }
    }
}
