import { DefaultLayoutModule } from './default-layout/default-layout.module';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LayoutComponent } from './layout.component';



@NgModule({
  declarations: [
    LayoutComponent
  ],
  imports: [
    CommonModule,
    DefaultLayoutModule,
  ],
  exports:[
    LayoutComponent
  ]
})
export class LayoutModule { }
