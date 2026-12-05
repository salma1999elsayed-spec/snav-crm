using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddKnowledgeArticleFieldsAndQueueObjects : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SupportedObjects",
                schema: "CRM",
                table: "Queue",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ArchivedBy",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ArchivedDate",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ArticleNumber",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Owner",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PublicationStatus",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Draft");

            migrationBuilder.AddColumn<DateTime>(
                name: "PublishedDate",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Summary",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UrlName",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ValidationStatus",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ViewCount",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "VisibleCustomer",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "VisibleInternal",
                schema: "CRM",
                table: "KnowledgeArticle",
                type: "bit",
                nullable: false,
                defaultValue: true);

            // Articles already published stay published: the new status column starts as Draft.
            migrationBuilder.Sql("UPDATE [CRM].[KnowledgeArticle] SET [PublicationStatus] = 'Published', [PublishedDate] = [CreatedAt] WHERE [IsPublished] = 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SupportedObjects",
                schema: "CRM",
                table: "Queue");

            migrationBuilder.DropColumn(
                name: "ArchivedBy",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "ArchivedDate",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "ArticleNumber",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "Owner",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "PublicationStatus",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "PublishedDate",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "Summary",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "UrlName",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "ValidationStatus",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "ViewCount",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "VisibleCustomer",
                schema: "CRM",
                table: "KnowledgeArticle");

            migrationBuilder.DropColumn(
                name: "VisibleInternal",
                schema: "CRM",
                table: "KnowledgeArticle");
        }
    }
}
