/** PrimeNG tag colours for a case's status and priority, as the customer sees them. */
export function statusSeverity(status: string | null | undefined): 'success' | 'info' | 'warning' | 'secondary' {
    const value = (status ?? '').toLowerCase();
    if (['closed', 'resolved'].includes(value)) { return 'success'; }
    if (['new'].includes(value)) { return 'info'; }
    if (['escalated', 'on hold', 'waiting on customer'].includes(value)) { return 'warning'; }
    return 'secondary';
}

export function prioritySeverity(priority: string | null | undefined): 'danger' | 'warning' | 'secondary' {
    const value = (priority ?? '').toLowerCase();
    if (value === 'high' || value === 'critical') { return 'danger'; }
    if (value === 'medium') { return 'warning'; }
    return 'secondary';
}
