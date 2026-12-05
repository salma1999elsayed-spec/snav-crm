namespace BuildingBlocks.EFCore;

/// <summary>
/// Turns off automatic audit capture for the work inside the scope (and everything it awaits), e.g. seeding a tenant's
/// reference data, which would otherwise write thousands of audit rows. Explicit audit writes still happen. Scopes
/// nest; dispose the handle to end one.
/// </summary>
public static class AuditSuppression
{
    private static readonly AsyncLocal<int> Depth = new();

    public static bool IsActive => Depth.Value > 0;

    public static IDisposable Begin()
    {
        Depth.Value++;
        return new Scope();
    }

    private sealed class Scope : IDisposable
    {
        private bool _disposed;

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }

            Depth.Value--;
            _disposed = true;
        }
    }
}
