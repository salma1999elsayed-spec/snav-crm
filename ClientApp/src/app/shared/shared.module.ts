import {NgModule} from '@angular/core';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';

//PrimeNG
import {TableModule} from 'primeng/table';
import {MessagesModule} from 'primeng/messages';
import {MessageModule} from 'primeng/message';
import {MenuModule} from 'primeng/menu';
import {FileUploadModule} from 'primeng/fileupload';
import {RadioButtonModule} from 'primeng/radiobutton';
import {CheckboxModule} from 'primeng/checkbox';
import {SelectButtonModule} from 'primeng/selectbutton';
import {ToggleButtonModule} from 'primeng/togglebutton';
import {TabViewModule} from 'primeng/tabview';
import {OverlayPanelModule} from 'primeng/overlaypanel';
import {CarouselModule} from 'primeng/carousel';
import {CalendarModule} from 'primeng/calendar';
import {MultiSelectModule} from 'primeng/multiselect';
import {DropdownModule} from 'primeng/dropdown';
import {StepsModule} from 'primeng/steps';
import {DialogModule} from 'primeng/dialog';
import {AccordionModule} from 'primeng/accordion';
import {SliderModule} from 'primeng/slider';
import {AutoCompleteModule} from 'primeng/autocomplete';
import {CardModule} from 'primeng/card';
import { HttpClient } from '@angular/common/http';
import { TranslateModule, TranslateLoader } from '@ngx-translate/core';
import { HttpLoaderFactory } from './translate-loader';
import { ConfirmationService, MessageService } from 'primeng/api';
import { FieldsetModule } from 'primeng/fieldset';
import {ConfirmDialogModule} from 'primeng/confirmdialog';
import {ToastModule} from 'primeng/toast';
import { TriStateCheckboxModule } from 'primeng/tristatecheckbox';
import { InputSwitchModule } from 'primeng/inputswitch';
import { LookupSelectModule } from './lookup-select/lookup-select.module';
import { PhoneInputModule } from './lookup-select/phone-input/phone-input.module';
import { AssignLabelDialogComponent } from './assign-label-dialog/assign-label-dialog.component';

// others

@NgModule({
  declarations: [


  ],
    imports: [
        FormsModule,
        TableModule,
        MessagesModule,
        MessageModule,
        MenuModule,
        FileUploadModule,
        RadioButtonModule,
        CheckboxModule,
        SelectButtonModule,
        ToggleButtonModule,
        TabViewModule,
        OverlayPanelModule,
        CarouselModule,
        CalendarModule,
        MultiSelectModule,
        DropdownModule,
        StepsModule,
        DialogModule,
        AccordionModule,
        SliderModule,
        AutoCompleteModule,
        CardModule,
        ReactiveFormsModule,
        FieldsetModule,
        TriStateCheckboxModule,
        InputSwitchModule,
        LookupSelectModule,
        PhoneInputModule,
        AssignLabelDialogComponent,
   
        
        TranslateModule.forChild({
          loader: {
              provide: TranslateLoader,
              useFactory: HttpLoaderFactory,
              deps: [HttpClient]
          }
      }),
    ],
  providers: [ConfirmationService,MessageService],
    exports: [
        FormsModule,
        TableModule,
        MessagesModule,
        MessageModule,
        MenuModule,
        FileUploadModule,
        RadioButtonModule,
        CheckboxModule,
        SelectButtonModule,
        ToggleButtonModule,
        TabViewModule,
        OverlayPanelModule,
        CarouselModule,
        CalendarModule,
        MultiSelectModule,
        DropdownModule,
        StepsModule,
        DialogModule,
        AccordionModule,
        SliderModule,
        AutoCompleteModule,
        CardModule,
        LookupSelectModule,
        PhoneInputModule,
        AssignLabelDialogComponent,

      
        ReactiveFormsModule,
        FieldsetModule,
        ConfirmDialogModule,
                ToastModule,
                TriStateCheckboxModule,
                InputSwitchModule

         


    ]

})
export class SharedModule {
}
