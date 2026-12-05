# Logs blocked requests on MyCrmDev and what the blocking session last ran, every second, for $Seconds.
param([int]$Seconds = 240)
$out = Join-Path $PSScriptRoot 'blockers.log'
Remove-Item $out -ErrorAction SilentlyContinue
$q = @"
SET NOCOUNT ON;
SELECT CONVERT(varchar(12), GETDATE(), 114) + ' db=' + DB_NAME(r.database_id) + ' elapsed=' + CAST(r.total_elapsed_time AS varchar) + ' status=' + r.status + ' cmd=' + r.command + ' blocked=' + CAST(r.session_id AS varchar) + ' by=' + CAST(r.blocking_session_id AS varchar)
  + ' wait=' + ISNULL(r.wait_type, '-') + '/' + ISNULL(r.last_wait_type, '-') + ' ' + CAST(r.wait_time AS varchar) + 'ms'
  + ' | blocked sql: ' + LEFT(REPLACE(REPLACE(bt.text, CHAR(13), ' '), CHAR(10), ' '), 200)
  + ' | blocker status=' + ISNULL(bs.status, '?') + ' open_tx=' + CAST(ISNULL(bs.open_transaction_count, -1) AS varchar)
  + ' program=' + ISNULL(bs.program_name, '') + ' last=' + ISNULL(CONVERT(varchar(12), bs.last_request_end_time, 114), '')
  + ' | blocker last sql: ' + LEFT(REPLACE(REPLACE(ISNULL(lt.text, ''), CHAR(13), ' '), CHAR(10), ' '), 400)
FROM sys.dm_exec_requests r
CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) bt
LEFT JOIN sys.dm_exec_sessions bs ON bs.session_id = r.blocking_session_id
LEFT JOIN sys.dm_exec_connections bc ON bc.session_id = r.blocking_session_id
OUTER APPLY sys.dm_exec_sql_text(bc.most_recent_sql_handle) lt
WHERE (r.blocking_session_id <> 0 OR r.wait_time > 3000 OR r.total_elapsed_time > 5000) AND r.session_id <> @@SPID AND DB_NAME(r.database_id) IN ('MyCrmDev', 'tempdb', 'master');
"@
$end = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $end) {
  $rows = sqlcmd -S "(localdb)\mssqllocaldb" -d master -I -h -1 -y 0 -Q $q
  if ($rows) { $rows | Where-Object { $_ -and $_.Trim() } | Add-Content $out }
  Start-Sleep -Milliseconds 1000
}
