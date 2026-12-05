using System.ComponentModel.DataAnnotations.Schema;
using System.Globalization;
using System.Linq.Expressions;
using System.Reflection;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.Model;
using BuildingBlocks.ServiceContracts.EfHelpers;

namespace CRM.Shared
{
    /// <summary>
    /// A list's filters, as GetPage receives them. BuildingBlocks' ApplyFilters handles string, bool, Guid,
    /// DateTime, int and float columns and silently skips the rest, so a filter on a nullable key (a contact's
    /// AccountId, a quote's OpportunityId) or on an amount did nothing and the list showed every record.
    /// These columns are filtered here, and text columns with REGEX as "contains"; everything else goes on to
    /// ApplyFilters unchanged.
    /// </summary>
    public static class ListFilters
    {
        private static readonly HashSet<Type> HandledHere = new()
        {
            typeof(Guid?), typeof(DateTime?), typeof(decimal), typeof(decimal?), typeof(int?),
            typeof(long), typeof(long?), typeof(double), typeof(double?),
        };

        private static readonly MethodInfo ContainsMethod = typeof(Enumerable).GetMethods()
            .Single(m => m.Name == nameof(Enumerable.Contains) && m.GetParameters().Length == 2);

        public static IQueryable<TSource> ApplyCrmFilters<TSource, TId>(this IQueryable<TSource> source,
            IDictionary<string, CommonPropFilterItemDto>? filters, ILogger logger)
            where TSource : Aggregate<TId>
        {
            if (filters is null || filters.Count == 0)
                return source;

            var props = typeof(TSource).GetProperties()
                .Where(p => p.GetCustomAttribute<NotMappedAttribute>() is null)
                .GroupBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

            var rest = new Dictionary<string, CommonPropFilterItemDto>();
            foreach (var (key, filter) in filters)
            {
                // A text column matched in part (REGEX, the lists' "contains" filters): ApplyFilters skips that operator.
                if (filter is { ConOp: CommonCondOpValue.Regex } && !string.IsNullOrWhiteSpace(filter.Value)
                    && props.TryGetValue(key, out var textProp) && textProp.PropertyType == typeof(string))
                {
                    source = source.Where(Contains<TSource>(textProp, filter.Value.Trim()));
                    continue;
                }
                if (filter is null || string.IsNullOrWhiteSpace(filter.Value)
                    || !props.TryGetValue(key, out var prop) || !HandledHere.Contains(prop.PropertyType))
                {
                    rest[key] = filter!;
                    continue;
                }

                var predicate = Predicate<TSource>(prop, filter);
                if (predicate is null)
                    logger.LogWarning("List filter {Key} = {Value} ({Op}) on {Entity} could not be read; ignored", key, filter.Value, filter.ConOp, typeof(TSource).Name);
                else
                    source = source.Where(predicate);
            }
            return rest.Count == 0 ? source : source.ApplyFilters<TSource, TId>(rest, logger);
        }

        private sealed record SearchText(string Value);

        private static Expression<Func<TSource, bool>> Contains<TSource>(PropertyInfo prop, string text)
        {
            var row = Expression.Parameter(typeof(TSource), "x");
            var member = Expression.Property(row, prop);
            var notNull = Expression.NotEqual(member, Expression.Constant(null, typeof(string)));
            // Read from a holder, so the text goes to SQL as a parameter rather than a literal.
            var value = Expression.Property(Expression.Constant(new SearchText(text)), nameof(SearchText.Value));
            var contains = Expression.Call(member, typeof(string).GetMethod(nameof(string.Contains), new[] { typeof(string) })!, value);
            return Expression.Lambda<Func<TSource, bool>>(Expression.AndAlso(notNull, contains), row);
        }

        private static Expression<Func<TSource, bool>>? Predicate<TSource>(PropertyInfo prop, CommonPropFilterItemDto filter)
        {
            var valueType = Nullable.GetUnderlyingType(prop.PropertyType) ?? prop.PropertyType;
            var row = Expression.Parameter(typeof(TSource), "x");
            var member = Expression.Property(row, prop);

            Expression? body;
            if (filter.ConOp is CommonCondOpValue.In or CommonCondOpValue.Nin)
            {
                var values = filter.Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                    .Select(v => Parse(v, valueType)).ToList();
                if (values.Count == 0 || values.Any(v => v is null))
                    return null;
                var list = Activator.CreateInstance(typeof(List<>).MakeGenericType(prop.PropertyType))!;
                var add = list.GetType().GetMethod("Add")!;
                foreach (var v in values)
                    add.Invoke(list, new[] { v });
                body = Expression.Call(ContainsMethod.MakeGenericMethod(prop.PropertyType), Expression.Constant(list), member);
                if (filter.ConOp == CommonCondOpValue.Nin)
                    body = Expression.Not(body);
            }
            else
            {
                var value = Parse(filter.Value, valueType);
                if (value is null)
                    return null;
                var constant = Expression.Constant(value, prop.PropertyType);
                body = filter.ConOp switch
                {
                    CommonCondOpValue.Eq => Expression.Equal(member, constant),
                    CommonCondOpValue.Ne => Expression.NotEqual(member, constant),
                    // Ids have no order: only equality and lists apply to them.
                    _ when valueType == typeof(Guid) => null,
                    CommonCondOpValue.Gt => Expression.GreaterThan(member, constant),
                    CommonCondOpValue.Gte => Expression.GreaterThanOrEqual(member, constant),
                    CommonCondOpValue.Lt => Expression.LessThan(member, constant),
                    CommonCondOpValue.Lte => Expression.LessThanOrEqual(member, constant),
                    _ => null,
                };
            }
            return body is null ? null : Expression.Lambda<Func<TSource, bool>>(body, row);
        }

        private static object? Parse(string text, Type type)
        {
            var value = text.Trim();
            if (type == typeof(Guid))
                return Guid.TryParse(value, out var g) ? g : null;
            if (type == typeof(DateTime))
                return DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var d) ? d : null;
            if (type == typeof(decimal))
                return decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var m) ? m : null;
            if (type == typeof(int))
                return int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var i) ? i : null;
            if (type == typeof(long))
                return long.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l) ? l : null;
            if (type == typeof(double))
                return double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var f) ? f : null;
            return null;
        }
    }
}
