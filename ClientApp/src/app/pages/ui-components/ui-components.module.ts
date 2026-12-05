import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiComponentsRoutingModule } from './ui-components-routing.module';
import { UiComponentsComponent } from './ui-components.component';
import { SharedModule } from 'src/app/shared/shared.module';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { RatingModule } from 'primeng/rating';
import { LayoutModule } from 'src/app/layout/layout.module';

@NgModule({
  declarations: [
    UiComponentsComponent
  ],
  imports: [
    CommonModule,
    UiComponentsRoutingModule,
    SharedModule,
    CardModule,
    TagModule,
    RatingModule,
    LayoutModule
  ]
})
export class UiComponentsModule {}
