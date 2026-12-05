import { Routes, RouterModule } from '@angular/router';
import { ProductListComponent } from './product-list/product-list.component';
import { ProductDetailComponent } from './product-detail/product-detail.component';
import { CategoriesPageComponent } from './categories/categories-page.component';

// Exposed as ProductsModule for a shell that mounts it at /crm/products. The shell mounts it nowhere
// today, so the same pages are served inside the CRM tab bar at PRODUCTS_URL (opportunities.routing).
const routes: Routes = [
  { path: '', component: ProductListComponent, data: { breadcrumb: 'Products' } },
  // Before ':id', or "categories" would be read as a product id.
  { path: 'categories', component: CategoriesPageComponent, data: { breadcrumb: 'Categories' } },
  { path: ':id', component: ProductDetailComponent, data: { breadcrumb: 'Product' } },
];

export const productsRoutes = RouterModule.forChild(routes);
