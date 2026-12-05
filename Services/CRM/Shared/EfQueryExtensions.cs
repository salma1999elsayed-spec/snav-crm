using System.ComponentModel.DataAnnotations.Schema;
using System.Globalization;
using System.Linq.Expressions;
using System.Reflection;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.Model;

// In the namespace the record lists already import (with EfQueryOrderExtensions and CRM.Shared.ListFilters).
namespace BuildingBlocks.ServiceContracts.EfHelpers
{
    /// <summary>
    /// A list request's filters and orders (CommonGetPageReqDto.filters / .orders) applied to an EF query.
    /// <para>
    /// Filters: each key names a mapped column of the entity (case-insensitive). Every filter is AND-ed;
    /// CommonPropFilterItemDto.level and .logOp are read by nobody yet (OR and grouped filters are for later).
    /// Columns of type string, bool, Guid, DateTime, int, float and double (not nullable) are filtered here;
    /// CRM.Shared.ListFilters.ApplyCrmFilters handles nullable, decimal and long columns and REGEX on text before
    /// passing the rest on. Operators: EQ and NE on all of them, GT/GTE/LT/LTE on dates and numbers, IN and NIN
    /// with comma-separated values (at most <see cref="MaxListValues"/>). Anything else is skipped and logged.
    /// </para>
    /// <para>Values are read with the invariant culture; a date without a time zone is UTC.</para>
    /// <para>TenantId is never filtered or sorted on: the tenant comes from the request, not from the list.</para>
    /// </summary>
    public static class EfQueryExtensions
    {
        public const int MaxListValues = 500;

        private const string TenantIdProperty = nameof(Aggregate<Guid>.TenantId);

        private static readonly HashSet<Type> FilterTypes = new()
        {
            typeof(string), typeof(bool), typeof(Guid), typeof(DateTime), typeof(int), typeof(float), typeof(double),
        };

        private static readonly HashSet<Type> OrderedTypes = new()
        {
            typeof(DateTime), typeof(int), typeof(float), typeof(double),
        };

        private static readonly MethodInfo EnumerableContains = typeof(Enumerable).GetMethods()
            .Single(m => m.Name == nameof(Enumerable.Contains) && m.GetParameters().Length == 2);

        public static IQueryable<TSource> ApplyFilters<TSource, TId>(this IQueryable<TSource> source,
            IDictionary<string, CommonPropFilterItemDto>? filters, ILogger logger)
            where TSource : Aggregate<TId>
        {
            if (filters is null || filters.Count == 0)
                return source;

            var columns = Columns<TSource>();
            foreach (var (key, filter) in filters)
            {
                if (filter is null || string.IsNullOrWhiteSpace(filter.Value))
                    continue;
                if (string.Equals(key, TenantIdProperty, StringComparison.OrdinalIgnoreCase))
                {
                    logger.LogWarning("List filter on {Key} of {Entity} ignored: the tenant comes from the request", key, typeof(TSource).Name);
                    continue;
                }
                if (!columns.TryGetValue(key, out var prop) || !FilterTypes.Contains(prop.PropertyType))
                {
                    logger.LogWarning("List filter {Key} on {Entity} ignored: no such column, or not one filtered here", key, typeof(TSource).Name);
                    continue;
                }

                var predicate = Predicate<TSource>(prop, filter, logger);
                if (predicate is null)
                    logger.LogWarning("List filter {Key} = {Value} ({Op}) on {Entity} could not be applied; ignored", key, filter.Value, filter.ConOp, typeof(TSource).Name);
                else
                    source = source.Where(predicate);
            }
            return source;
        }

        public static IQueryable<TSource> ApplyOrders<TSource, TId>(this IQueryable<TSource> source,
            IDictionary<string, CommonPropOrderValue>? orders, ILogger logger)
            where TSource : Aggregate<TId>
        {
            if (orders is null || orders.Count == 0)
                return source;

            var columns = Columns<TSource>();
            var ordered = false;
            foreach (var (key, direction) in orders)
            {
                if (string.Equals(key, TenantIdProperty, StringComparison.OrdinalIgnoreCase))
                {
                    logger.LogWarning("List order on {Key} of {Entity} ignored: the tenant comes from the request", key, typeof(TSource).Name);
                    continue;
                }
                if (!columns.TryGetValue(key, out var prop) || !IsSortable(prop.PropertyType))
                {
                    logger.LogWarning("List order {Key} on {Entity} ignored: no such column", key, typeof(TSource).Name);
                    continue;
                }

                var row = Expression.Parameter(typeof(TSource), "x");
                var keySelector = Expression.Lambda(Expression.Property(row, prop), row);
                var descending = direction == CommonPropOrderValue.Desc;
                var method = (ordered, descending) switch
                {
                    (false, false) => nameof(Queryable.OrderBy),
                    (false, true) => nameof(Queryable.OrderByDescending),
                    (true, false) => nameof(Queryable.ThenBy),
                    (true, true) => nameof(Queryable.ThenByDescending),
                };
                source = (IQueryable<TSource>)typeof(Queryable).GetMethods()
                    .Single(m => m.Name == method && m.GetParameters().Length == 2)
                    .MakeGenericMethod(typeof(TSource), prop.PropertyType)
                    .Invoke(null, new object[] { source, keySelector })!;
                ordered = true;
            }
            return source;
        }

        private static readonly HashSet<string> OrderingMethods = new()
        {
            nameof(Queryable.OrderBy), nameof(Queryable.OrderByDescending), nameof(Queryable.ThenBy), nameof(Queryable.ThenByDescending),
        };

        /// <summary>
        /// A query made ready to be paged (call it right before Skip/Take): without an order the database returns a
        /// page in whatever order it reads the rows, so the same record can show on two pages and another on none.
        /// <list type="bullet">
        /// <item>No sort: newest first (CreatedAt descending), then Id.</item>
        /// <item>Ends in a sort (ApplyOrders, ApplyOrdersOrNewest, an OrderBy): Id is added as the last tie-breaker.</item>
        /// <item>Sorted earlier in the chain (an OrderBy followed by a Where or Include), or rows without CreatedAt/Id:
        /// left as they are.</item>
        /// </list>
        /// Only for paged lists; a whole list (GetAll, lookups) keeps its own order.
        /// </summary>
        public static IQueryable<T> OrderForPaging<T>(this IQueryable<T> source)
        {
            var id = typeof(T).GetProperty("Id", BindingFlags.Public | BindingFlags.Instance);
            if (source.Expression is MethodCallExpression last && IsOrdering(last))
                return id is null ? source : Order(source, nameof(Queryable.ThenBy), id);
            if (IsSortedEarlier(source.Expression))
                return source;
            var createdAt = typeof(T).GetProperty(nameof(Aggregate<Guid>.CreatedAt), BindingFlags.Public | BindingFlags.Instance);
            if (createdAt is null || id is null)
                return source;
            return Order(Order(source, nameof(Queryable.OrderByDescending), createdAt), nameof(Queryable.ThenBy), id);
        }

        private static bool IsOrdering(MethodCallExpression call) =>
            call.Method.DeclaringType == typeof(Queryable) && OrderingMethods.Contains(call.Method.Name);

        private static bool IsSortedEarlier(Expression expression)
        {
            for (var e = expression as MethodCallExpression; e is not null; e = e.Arguments.FirstOrDefault() as MethodCallExpression)
                if (IsOrdering(e))
                    return true;
            return false;
        }

        private static IQueryable<T> Order<T>(IQueryable<T> source, string method, PropertyInfo property)
        {
            var row = Expression.Parameter(typeof(T), "x");
            var key = Expression.Lambda(Expression.Property(row, property), row);
            var call = Expression.Call(typeof(Queryable), method, new[] { typeof(T), property.PropertyType }, source.Expression, Expression.Quote(key));
            return source.Provider.CreateQuery<T>(call);
        }

        /// <summary>The entity's mapped, readable properties by name, case-insensitive.</summary>
        private static Dictionary<string, PropertyInfo> Columns<TSource>() =>
            typeof(TSource).GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.CanRead && p.GetIndexParameters().Length == 0 && p.GetCustomAttribute<NotMappedAttribute>() is null)
                .GroupBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        private static bool IsSortable(Type type)
        {
            var t = Nullable.GetUnderlyingType(type) ?? type;
            return t.IsPrimitive || t.IsEnum || t == typeof(string) || t == typeof(Guid) || t == typeof(DateTime)
                || t == typeof(DateTimeOffset) || t == typeof(decimal) || t == typeof(TimeSpan) || t == typeof(DateOnly);
        }

        private static Expression<Func<TSource, bool>>? Predicate<TSource>(PropertyInfo prop, CommonPropFilterItemDto filter, ILogger logger)
        {
            var type = prop.PropertyType;
            var row = Expression.Parameter(typeof(TSource), "x");
            var member = Expression.Property(row, prop);
            Expression? body;

            if (filter.ConOp is CommonCondOpValue.In or CommonCondOpValue.Nin)
            {
                var parts = filter.Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                var values = new List<object>();
                foreach (var part in parts)
                {
                    var v = Parse(part, type);
                    if (v is null)
                        return null;
                    if (!values.Contains(v))
                        values.Add(v);
                }
                if (values.Count == 0)
                    return null;
                if (values.Count > MaxListValues)
                {
                    logger.LogWarning("List filter {Key} on {Entity} has {Count} values; only the first {Max} are used",
                        prop.Name, typeof(TSource).Name, values.Count, MaxListValues);
                    values = values.Take(MaxListValues).ToList();
                }
                var list = (System.Collections.IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(type))!;
                foreach (var v in values)
                    list.Add(v);
                body = Expression.Call(EnumerableContains.MakeGenericMethod(type), Expression.Constant(list), member);
                if (filter.ConOp == CommonCondOpValue.Nin)
                    body = Expression.Not(body);
            }
            else
            {
                var value = Parse(filter.Value, type);
                if (value is null)
                    return null;
                var parameter = Parameter(value, type);
                body = filter.ConOp switch
                {
                    CommonCondOpValue.Eq => Expression.Equal(member, parameter),
                    CommonCondOpValue.Ne => Expression.NotEqual(member, parameter),
                    _ when !OrderedTypes.Contains(type) => null,
                    CommonCondOpValue.Gt => Expression.GreaterThan(member, parameter),
                    CommonCondOpValue.Gte => Expression.GreaterThanOrEqual(member, parameter),
                    CommonCondOpValue.Lt => Expression.LessThan(member, parameter),
                    CommonCondOpValue.Lte => Expression.LessThanOrEqual(member, parameter),
                    _ => null,
                };
            }
            return body is null ? null : Expression.Lambda<Func<TSource, bool>>(body, row);
        }

        /// <summary>The value read from a holder, so EF sends it as a SQL parameter rather than a literal.</summary>
        private static Expression Parameter(object value, Type type)
        {
            var holder = Activator.CreateInstance(typeof(ValueHolder<>).MakeGenericType(type), value)!;
            return Expression.Property(Expression.Constant(holder), nameof(ValueHolder<int>.Value));
        }

        private sealed class ValueHolder<T>
        {
            public ValueHolder(T value) => Value = value;
            public T Value { get; }
        }

        private static object? Parse(string text, Type type)
        {
            var value = text.Trim();
            if (type == typeof(string))
                return value;
            if (type == typeof(bool))
                return bool.TryParse(value, out var b) ? b : null;
            if (type == typeof(Guid))
                return Guid.TryParse(value, out var g) ? g : null;
            if (type == typeof(DateTime))
                return DateTime.TryParse(value, CultureInfo.InvariantCulture,
                    DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var d) ? d : null;
            if (type == typeof(int))
                return int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var i) ? i : null;
            if (type == typeof(float))
                return float.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var f) ? f : null;
            if (type == typeof(double))
                return double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n : null;
            return null;
        }
    }
}
