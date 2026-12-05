using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class MActivity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Activity",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ArabicDescription = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ActivityTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActivityStateId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActivityPriorityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    StartDateTime = table.Column<DateTime>(type: "datetime2", nullable: true),
                    EndDateTime = table.Column<DateTime>(type: "datetime2", nullable: true),
                    AllDay = table.Column<bool>(type: "bit", nullable: true),
                    Subject = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Agenda = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Summary = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Result = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Interest = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    NextSteps = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    NextIntermediateDate = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ActionPoints = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AttachedFile = table.Column<byte[]>(type: "varbinary(max)", nullable: true),
                    AttachedFileName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Activity", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Activity_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Activity_ActivityPriority_ActivityPriorityId",
                        column: x => x.ActivityPriorityId,
                        principalSchema: "CRM",
                        principalTable: "ActivityPriority",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Activity_ActivityState_ActivityStateId",
                        column: x => x.ActivityStateId,
                        principalSchema: "CRM",
                        principalTable: "ActivityState",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Activity_ActivityType_ActivityTypeId",
                        column: x => x.ActivityTypeId,
                        principalSchema: "CRM",
                        principalTable: "ActivityType",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Activity_AccountId",
                schema: "CRM",
                table: "Activity",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ActivityPriorityId",
                schema: "CRM",
                table: "Activity",
                column: "ActivityPriorityId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ActivityStateId",
                schema: "CRM",
                table: "Activity",
                column: "ActivityStateId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ActivityTypeId",
                schema: "CRM",
                table: "Activity",
                column: "ActivityTypeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Activity",
                schema: "CRM");
        }
    }
}
