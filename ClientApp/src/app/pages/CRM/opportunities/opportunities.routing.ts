import { Routes } from '@angular/router';
import { OpportunitiesListComponent } from './opportunities-list/opportunities-list.component';
import { OpportunityDetailComponent } from './opportunity-detail/opportunity-detail.component';
import { ProductListComponent } from '../products/product-list/product-list.component';
import { ProductDetailComponent } from '../products/product-detail/product-detail.component';
import { CategoriesPageComponent } from '../products/categories/categories-page.component';
import { PriceBooksComponent } from './price-books/price-books.component';

export const OPPORTUNITIES_ROUTES: Routes = [
  { path: '', component: OpportunitiesListComponent, data: { breadcrumb: 'Opportunities' } },
  { path: 'opportunities-list', component: OpportunitiesListComponent, data: { breadcrumb: 'Opportunities' } },
  { path: 'opportunities', component: OpportunitiesListComponent, data: { breadcrumb: 'Opportunities' } },
  { path: 'opportunity-detail/:id', component: OpportunityDetailComponent, data: { breadcrumb: 'Opportunity' } },
  // Products (Product2): the list with each product's Standard Price, its page and its categories,
  // inside the CRM tab bar. The old product-leads page is now this one (PRODUCTS_URL).
  { path: 'products', component: ProductListComponent, data: { breadcrumb: 'Products' } },
  // Before products/:id, or "categories" would be read as a product id.
  { path: 'products/categories', component: CategoriesPageComponent, data: { breadcrumb: 'Categories' } },
  { path: 'products/:id', component: ProductDetailComponent, data: { breadcrumb: 'Product' } },
  { path: 'product-leads', redirectTo: 'products', pathMatch: 'full' },
  { path: 'price', component: PriceBooksComponent, data: { breadcrumb: 'Price Books' } },
  { path: 'price-books', component: PriceBooksComponent, data: { breadcrumb: 'Price Books' } },
  // Analytics, Orders and Opportunities all link to a specific book by id. The component
  // shows the whole list either way, but without this the link is an unmatched route.
  { path: 'price-books/:id', component: PriceBooksComponent, data: { breadcrumb: 'Price Books' } },
];
