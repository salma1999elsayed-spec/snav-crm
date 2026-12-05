using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class CaseQueue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "QueueId",
                schema: "CRM",
                table: "Case",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Case_QueueId",
                schema: "CRM",
                table: "Case",
                column: "QueueId");

            migrationBuilder.AddForeignKey(
                name: "FK_Case_Queue_QueueId",
                schema: "CRM",
                table: "Case",
                column: "QueueId",
                principalSchema: "CRM",
                principalTable: "Queue",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Case_Queue_QueueId",
                schema: "CRM",
                table: "Case");

            migrationBuilder.DropIndex(
                name: "IX_Case_QueueId",
                schema: "CRM",
                table: "Case");

            migrationBuilder.DropColumn(
                name: "QueueId",
                schema: "CRM",
                table: "Case");
        }
    }
}
