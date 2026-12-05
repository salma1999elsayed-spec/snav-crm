using System.Reflection;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.Mapster;

public static class MapsterExtensions
{
    /// <summary>
    /// Registers Mapster's <see cref="MapsterMapper.IMapper"/> with the global config, after scanning
    /// <paramref name="assembly"/> for <see cref="global::Mapster.IRegister"/> mapping classes.
    /// </summary>
    public static IServiceCollection AddCustomMapster(this IServiceCollection services, Assembly assembly)
    {
        var config = global::Mapster.TypeAdapterConfig.GlobalSettings;
        config.Scan(assembly);
        services.AddSingleton(config);
        services.AddScoped<MapsterMapper.IMapper, MapsterMapper.ServiceMapper>();
        return services;
    }
}
