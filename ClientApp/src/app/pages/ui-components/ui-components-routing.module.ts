import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { UiComponentsComponent } from './ui-components.component';
import { LayoutComponent } from 'src/app/layout/layout.component';

const routes: Routes = [
  // {
    // path:'',
    // component:LayoutComponent,
    // children:[
  {
    path:'',
    component:UiComponentsComponent
  }
// ]
// }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class UiComponentsRoutingModule { }
