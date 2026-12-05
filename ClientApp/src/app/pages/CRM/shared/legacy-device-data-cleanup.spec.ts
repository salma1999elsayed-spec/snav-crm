import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  LEGACY_INDEXED_DB_NAME,
  provideLegacyDeviceDataCleanup,
  removeLegacyDeviceData,
} from './legacy-device-data-cleanup';

/** A Storage held in memory, so a test sees exactly what it put there. */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  constructor(initial: Record<string, string> = {}) { Object.entries(initial).forEach(([k, v]) => this.items.set(k, v)); }
  get length(): number { return this.items.size; }
  clear(): void { this.items.clear(); }
  getItem(key: string): string | null { return this.items.has(key) ? this.items.get(key)! : null; }
  key(index: number): string | null { return [...this.items.keys()][index] ?? null; }
  removeItem(key: string): void { this.items.delete(key); }
  setItem(key: string, value: string): void { this.items.set(key, value); }
  keys(): string[] { return [...this.items.keys()].sort(); }
}

/** What the sign-in, the shell and the other apps keep: none of it is the CRM's old device data. */
const KEPT = {
  accessToken: 'x.y.z',
  language: 'en',
  tenantInfo: '{"name":"snavcrm"}',
  'msal.account.keys': '[]',
  'crm-record-changes.snavcrm': 'not a device store',
  'crm.localOverlayish': 'no dot after the name',
};

describe('removeLegacyDeviceData', () => {
  const noDatabases = null;

  it('removes the device store and the read cache of every tenant, and nothing else', () => {
    const storage = new MemoryStorage({
      ...KEPT,
      'crm.localOverlay.snavcrm': '{"collections":{"apiPendingWrites":[],"apiIdMap":[],"recentlyCreatedRecords":[]}}',
      'crm.localOverlay.kitsys': '{"collections":{}}',
      'crm.apiCache.snavcrm': '{"records":{},"lookups":{}}',
      'crm.apiCache.default': '{}',
    });

    removeLegacyDeviceData(storage, noDatabases);

    expect(storage.keys()).toEqual(Object.keys(KEPT).sort());
  });

  it('deletes the database that held the attached files', () => {
    const request = {} as IDBOpenDBRequest;
    const databases = jasmine.createSpyObj<IDBFactory>('indexedDB', { deleteDatabase: request });

    removeLegacyDeviceData(new MemoryStorage(), databases);

    expect(databases.deleteDatabase).toHaveBeenCalledOnceWith(LEGACY_INDEXED_DB_NAME);
    expect(LEGACY_INDEXED_DB_NAME).toBe('crm-record-files');
    // A database another tab still holds open, or one the browser will not delete, is not an error to show.
    expect(typeof request.onerror).toBe('function');
    expect(typeof request.onblocked).toBe('function');
  });

  it('works without storage or IndexedDB, as in a sandboxed frame or a browser without them', () => {
    expect(() => removeLegacyDeviceData(null, null)).not.toThrow();
  });

  it('never throws, and removes what it can, when the browser refuses', () => {
    const storage = new MemoryStorage({ 'crm.apiCache.a': '{}', 'crm.apiCache.b': '{}', accessToken: 't' });
    const remove = spyOn(storage, 'removeItem').and.callFake((key: string) => {
      if (key === 'crm.apiCache.a') { throw new DOMException('denied', 'SecurityError'); }
      MemoryStorage.prototype.removeItem.call(storage, key);
    });
    const databases = jasmine.createSpyObj<IDBFactory>('indexedDB', ['deleteDatabase']);
    (databases.deleteDatabase as jasmine.Spy).and.throwError(new DOMException('private mode', 'InvalidStateError'));

    expect(() => removeLegacyDeviceData(storage, databases)).not.toThrow();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(storage.keys()).toEqual(['accessToken', 'crm.apiCache.a']);

    const unreadable = { get length(): number { throw new DOMException('denied', 'SecurityError'); } } as unknown as Storage;
    expect(() => removeLegacyDeviceData(unreadable, null)).not.toThrow();
  });

  describe('in this browser', () => {
    const LEGACY_KEY = 'crm.localOverlay.legacy-cleanup-spec';
    const KEPT_KEY = 'legacy-cleanup-spec.kept';

    afterEach(() => {
      localStorage.removeItem(LEGACY_KEY);
      localStorage.removeItem(KEPT_KEY);
    });

    it('clears the real localStorage and deletes the real database', done => {
      localStorage.setItem(LEGACY_KEY, '{}');
      localStorage.setItem(KEPT_KEY, 'stays');
      const create = indexedDB.open(LEGACY_INDEXED_DB_NAME, 1);
      create.onupgradeneeded = () => create.result.createObjectStore('files');
      create.onerror = () => done.fail('could not create the old database');
      create.onsuccess = () => {
        create.result.close();

        removeLegacyDeviceData();

        expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
        expect(localStorage.getItem(KEPT_KEY)).toBe('stays');
        // Requests for one database run in order: opened after the delete, it is new again.
        let wasThere = true;
        const reopen = indexedDB.open(LEGACY_INDEXED_DB_NAME);
        reopen.onupgradeneeded = event => { wasThere = event.oldVersion > 0; };
        reopen.onerror = () => done.fail('could not open the database again');
        reopen.onsuccess = () => {
          reopen.result.close();
          indexedDB.deleteDatabase(LEGACY_INDEXED_DB_NAME);
          expect(wasThere).toBeFalse();
          done();
        };
      };
    });
  });
});

describe('provideLegacyDeviceDataCleanup', () => {
  const LEGACY_KEY = 'crm.apiCache.legacy-cleanup-provider-spec';

  afterEach(() => localStorage.removeItem(LEGACY_KEY));

  it('removes the old device data when the module that provides it loads', () => {
    localStorage.setItem(LEGACY_KEY, '{}');
    TestBed.configureTestingModule({ providers: [provideLegacyDeviceDataCleanup()] });

    TestBed.inject(Injector);

    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });
});
