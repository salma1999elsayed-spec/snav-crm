using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCaseArticleAndFullLeadConversion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CaseArticle",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KnowledgeArticleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CaseArticle", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CaseArticle_Case_CaseId",
                        column: x => x.CaseId,
                        principalSchema: "CRM",
                        principalTable: "Case",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CaseArticle_KnowledgeArticle_KnowledgeArticleId",
                        column: x => x.KnowledgeArticleId,
                        principalSchema: "CRM",
                        principalTable: "KnowledgeArticle",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CaseArticle_CaseId_KnowledgeArticleId",
                schema: "CRM",
                table: "CaseArticle",
                columns: new[] { "CaseId", "KnowledgeArticleId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CaseArticle_KnowledgeArticleId",
                schema: "CRM",
                table: "CaseArticle",
                column: "KnowledgeArticleId");

            migrationBuilder.CreateIndex(
                name: "IX_CaseArticle_TenantId",
                schema: "CRM",
                table: "CaseArticle",
                column: "TenantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CaseArticle",
                schema: "CRM");
        }
    }
}
