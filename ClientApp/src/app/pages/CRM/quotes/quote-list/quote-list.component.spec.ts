import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Params, convertToParamMap, provideRouter } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CatalogStub, provideCatalogStub } from '../../products/catalog.testing';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { SalesServerStub, provideSalesServerStub } from '../sales-server.testing';
import { QuoteListComponent } from './quote-list.component';

const QUOTE = 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7';
const DEAL = 'b8b8b8b8-b8b8-48b8-88b8-b8b8b8b8b8b8';
const ACCOUNT = 'c9c9c9c9-c9c9-49c9-89c9-c9c9c9c9c9c9';

describe('QuoteListComponent', () => {
  let fixture: ComponentFixture<QuoteListComponent>;
  let component: QuoteListComponent;
  let rows: any[];
  let lastQuery: ServerPageQuery | undefined;
  const pageApi = {
    page: (_entity: string, _i: number, _s: number, query: ServerPageQuery = {}) => {
      lastQuery = query;
      return of({ items: rows, total: rows.length });
    },
  };

  const open = async (query?: Params) => {
    const server = new SalesServerStub(new CatalogStub());
    await TestBed.configureTestingModule({
      imports: [QuoteListComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        provideAllPermissions(),
        { provide: CrmPageApi, useValue: pageApi },
        provideCatalogStub(server.catalog),
        ...provideSalesServerStub(server),
        ...(query ? [{ provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }] : []),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(QuoteListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const text = (): string => fixture.nativeElement.textContent;
  const accountNote = () => fixture.nativeElement.querySelector('[data-test="account-filter"]') as HTMLElement | null;
  const newQuoteButtons = () => (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLElement[])
    .filter(b => b.textContent!.includes('New Quote'));

  beforeEach(() => {
    rows = [];
    lastQuery = undefined;
  });

  describe('standalone', () => {
    it('offers New Quote in the header and on the empty list, and opens it', async () => {
      await open();
      expect(newQuoteButtons().length).toBe(2);
      expect(text()).toContain('Create a quote from an opportunity');
      newQuoteButtons()[0].click();
      expect(component.displayNew).toBeTrue();
    });

    it('needs the permission to add', async () => {
      await open();
      component.canAdd = false;
      fixture.detectChanges();
      expect(newQuoteButtons().length).toBe(0);
      component.openNew();
      expect(component.displayNew).toBeFalse();
    });

    it('lists the quotes, with no source to choose', async () => {
      await open();
      expect(lastQuery?.filters?.['Source']).toBeUndefined();
      expect(fixture.nativeElement.querySelector('[data-test="list-source"]')).toBeNull();
      expect(text()).not.toContain('incl. VAT');
    });

    it('searches the name of the account a View All opened it on, with no account filter', async () => {
      await open({ q: 'Veynor Trading', accountId: ACCOUNT });
      expect(lastQuery?.search).toBe('Veynor Trading');
      expect(lastQuery?.filters?.['AccountId']).toBeUndefined();
      expect(component.searchTerm).toBe('Veynor Trading');
      expect(accountNote()).toBeNull();
    });

    it('calls a syncing quote Synced', async () => {
      rows = [{ id: QUOTE, name: 'Mine', status: 'Draft', isSynced: true, grandTotal: 10, opportunityName: 'Deal' }];
      await open();
      expect(fixture.nativeElement.querySelector('.qt-sync').textContent).toContain('Synced');
    });
  });
});
