import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LookupSelectComponent } from './lookup-select.component';
import { FormsModule } from '@angular/forms';
import { DropdownModule } from 'primeng/dropdown';
import { ApiMergedLocalePipe } from '../pipes/api-merged-locale.pipe';
// import { ApiMergedLocalePipe } from '../pipes/api-merged-locale.pipe';

@NgModule({
  declarations: [LookupSelectComponent, ApiMergedLocalePipe],
  imports: [CommonModule, DropdownModule, FormsModule],
  exports: [LookupSelectComponent],
})
export class LookupSelectModule {}
