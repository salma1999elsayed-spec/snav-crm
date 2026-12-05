import { ENVIRONMENT_INITIALIZER, EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';

/**
 * What earlier versions of the CRM kept in the browser, which it no longer reads or writes: every CRM screen reads
 * from and writes to the server now. Each tenant had its own copy, so every key with these prefixes goes.
 *
 * - `crm.localOverlay.<tenant>`: the device store (LocalOverlayService), holding the lists the server had no table
 *   for, the writes waiting to be sent while the server was unreachable (apiPendingWrites), the server ids those
 *   writes were given (apiIdMap) and the records created on this device (recentlyCreatedRecords).
 * - `crm.apiCache.<tenant>`: the last good answer to each read (CrmApiCache), shown while the server was down.
 */
export const LEGACY_LOCAL_STORAGE_PREFIXES: readonly string[] = ['crm.localOverlay.', 'crm.apiCache.'];

/** The IndexedDB database that held the bytes of the files attached to records on this device. */
export const LEGACY_INDEXED_DB_NAME = 'crm-record-files';

/** The browser's storage, or null where reading it is refused (a sandboxed frame, storage blocked). */
function browserLocalStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function browserIndexedDb(): IDBFactory | null {
  try { return typeof indexedDB === 'undefined' ? null : indexedDB; } catch { return null; }
}

/**
 * Removes what earlier versions of the CRM left in this browser (see LEGACY_LOCAL_STORAGE_PREFIXES and
 * LEGACY_INDEXED_DB_NAME). Nothing else is touched: the sign-in token, the language, the tenant and the other
 * apps' keys stay. It never throws, so it cannot stop a page from opening.
 */
export function removeLegacyDeviceData(
  storage: Storage | null = browserLocalStorage(),
  databases: IDBFactory | null = browserIndexedDb(),
): void {
  try {
    if (storage) {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && LEGACY_LOCAL_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))) { keys.push(key); }
      }
      // Collected first: removing a key while walking the indexes would skip the one after it.
      keys.forEach(key => {
        try { storage.removeItem(key); } catch { /* the rest still go */ }
      });
    }
  } catch { /* storage unavailable */ }

  try {
    const request = databases?.deleteDatabase(LEGACY_INDEXED_DB_NAME);
    if (request) {
      // Deleting a database that is not there succeeds; a failure or a block is nothing to report.
      request.onerror = event => event.preventDefault();
      request.onblocked = () => undefined;
    }
  } catch { /* IndexedDB unavailable */ }
}

/**
 * For the providers of every module the shell loads from this remote (webpack.config.js `exposes`), and of the
 * standalone app (AppModule): whichever loads first removes what earlier versions left in the browser
 * (removeLegacyDeviceData). A module loaded after it finds nothing left, so running again costs nothing.
 */
export function provideLegacyDeviceDataCleanup(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ENVIRONMENT_INITIALIZER, multi: true, useValue: () => removeLegacyDeviceData() },
  ]);
}
