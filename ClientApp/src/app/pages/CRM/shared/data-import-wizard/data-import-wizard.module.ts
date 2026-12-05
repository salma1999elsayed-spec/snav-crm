import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { RadioButtonModule } from 'primeng/radiobutton';
import { DataImportWizardComponent } from './data-import-wizard.component';

/**
 * Imported by each CRM feature module that offers an import (Leads, Contacts,
 * Accounts, Opportunities). The wizard itself is entity-agnostic — it is driven by
 * the ImportSchema passed to it.
 */
@NgModule({
  declarations: [DataImportWizardComponent],
  imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, DialogModule, DropdownModule, RadioButtonModule],
  exports: [DataImportWizardComponent],
})
export class DataImportWizardModule { }
