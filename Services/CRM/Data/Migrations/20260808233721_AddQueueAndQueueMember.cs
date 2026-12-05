using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddQueueAndQueueMember : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "QueueId",
                schema: "CRM",
                table: "Lead",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Queue",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Queue", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "QueueMember",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QueueId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QueueMember", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QueueMember_Queue_QueueId",
                        column: x => x.QueueId,
                        principalSchema: "CRM",
                        principalTable: "Queue",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Lead_QueueId",
                schema: "CRM",
                table: "Lead",
                column: "QueueId");

            migrationBuilder.CreateIndex(
                name: "IX_Queue_TenantId",
                schema: "CRM",
                table: "Queue",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_QueueMember_QueueId_UserId",
                schema: "CRM",
                table: "QueueMember",
                columns: new[] { "QueueId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_QueueMember_TenantId",
                schema: "CRM",
                table: "QueueMember",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Lead_Queue_QueueId",
                schema: "CRM",
                table: "Lead",
                column: "QueueId",
                principalSchema: "CRM",
                principalTable: "Queue",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Lead_Queue_QueueId",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropTable(
                name: "QueueMember",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "Queue",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Lead_QueueId",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "QueueId",
                schema: "CRM",
                table: "Lead");
        }
    }
}
