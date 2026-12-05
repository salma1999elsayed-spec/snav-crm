// CRM/Category/CategoryRules.cs
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Category
{
    /// <summary>The tree rules shared by create and update.</summary>
    public static class CategoryRules
    {
        public static async System.Threading.Tasks.Task EnsureCatalogExistsAsync(ApplicationDbContext context, Guid catalogId, CancellationToken ct)
        {
            if (!await context.Set<CRM.Models.Catalog>().AnyAsync(x => x.Id == catalogId, ct))
                throw new BuildingBlocks.Exceptions.ValidationException("The selected catalog does not exist.");
        }

        /// <summary>
        /// The parent must exist and sit in the same catalog. On update (<paramref name="selfId"/> set)
        /// it also may not be the category itself or anything beneath it, which would make a loop.
        /// </summary>
        public static async System.Threading.Tasks.Task EnsureParentIsValidAsync(ApplicationDbContext context, Guid catalogId,
            Guid? parentId, Guid? selfId, CancellationToken ct)
        {
            if (parentId is null) return;

            var parent = await context.Set<CRM.Models.Category>().AsNoTracking()
                .Where(x => x.Id == parentId)
                .Select(x => new { x.Id, x.CatalogId })
                .FirstOrDefaultAsync(ct)
                ?? throw new BuildingBlocks.Exceptions.ValidationException("The selected parent category does not exist.");

            if (parent.CatalogId != catalogId)
                throw new BuildingBlocks.Exceptions.ValidationException("The parent category must be in the same catalog.");

            if (selfId is null) return;

            // Walk up from the proposed parent; meeting this category on the way means a loop.
            var all = await context.Set<CRM.Models.Category>().AsNoTracking()
                .Where(x => x.CatalogId == catalogId)
                .Select(x => new { x.Id, x.ParentCategoryId })
                .ToDictionaryAsync(x => x.Id, x => x.ParentCategoryId, ct);
            Guid? cursor = parentId;
            var seen = new HashSet<Guid>();
            while (cursor is Guid id && seen.Add(id))
            {
                if (id == selfId)
                    throw new BuildingBlocks.Exceptions.ValidationException("A category cannot be placed under itself or one of its subcategories.");
                cursor = all.TryGetValue(id, out var next) ? next : null;
            }
        }

        /// <summary>An active category sits in an active catalog, under an active parent (409 otherwise).</summary>
        public static async System.Threading.Tasks.Task EnsureActiveAncestorsAsync(ApplicationDbContext context, Guid catalogId,
            Guid? parentId, CancellationToken ct)
        {
            if (await context.Set<CRM.Models.Catalog>().AnyAsync(x => x.Id == catalogId && !x.IsActive, ct))
                throw new BuildingBlocks.Exceptions.ConflictException("The catalog is inactive, so its categories cannot be active. Activate the catalog first.");
            if (parentId is Guid parent && await context.Set<CRM.Models.Category>().AnyAsync(x => x.Id == parent && !x.IsActive, ct))
                throw new BuildingBlocks.Exceptions.ConflictException("The parent category is inactive. Activate it first, or make this category inactive too.");
        }

        /// <summary>A category with active subcategories cannot be deactivated (409): deactivate them first.</summary>
        public static async System.Threading.Tasks.Task EnsureCategoryCanDeactivateAsync(ApplicationDbContext context, Guid categoryId, CancellationToken ct)
        {
            var active = await context.Set<CRM.Models.Category>().CountAsync(x => x.ParentCategoryId == categoryId && x.IsActive, ct);
            if (active > 0)
                throw new BuildingBlocks.Exceptions.ConflictException(
                    $"This category has {active} active subcategor{(active == 1 ? "y" : "ies")}. Deactivate {(active == 1 ? "it" : "them")} first.");
        }

        /// <summary>A catalog with active categories cannot be deactivated (409): deactivate them first.</summary>
        public static async System.Threading.Tasks.Task EnsureCatalogCanDeactivateAsync(ApplicationDbContext context, Guid catalogId, CancellationToken ct)
        {
            var active = await context.Set<CRM.Models.Category>().CountAsync(x => x.CatalogId == catalogId && x.IsActive, ct);
            if (active > 0)
                throw new BuildingBlocks.Exceptions.ConflictException(
                    $"This catalog has {active} active categor{(active == 1 ? "y" : "ies")}. Deactivate {(active == 1 ? "it" : "them")} first.");
        }

        public static async System.Threading.Tasks.Task EnsureNameIsFreeAsync(ApplicationDbContext context, Guid catalogId,
            Guid? parentId, string name, Guid? selfId, CancellationToken ct)
        {
            var taken = await context.Set<CRM.Models.Category>().AnyAsync(x =>
                x.CatalogId == catalogId && x.ParentCategoryId == parentId && x.Name == name && x.Id != selfId, ct);
            if (taken)
                throw new BuildingBlocks.Exceptions.ConflictException($"A category named \"{name}\" already exists at that level of the catalog.");
        }
    }
}
