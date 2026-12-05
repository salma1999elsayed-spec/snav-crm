
import { LayoutModule } from './layout/layout.module';
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { ButtonModule } from 'primeng/button';
import { HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { TranslateModule, TranslateLoader } from '@ngx-translate/core';
import { HttpLoaderFactory } from './shared/translate-loader';
import { ServiceModule } from './core/service/service.module';
import { CardModule } from 'primeng/card';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { SharedModule } from './shared/shared.module';
import { provideCrmTextWrap } from './pages/CRM/shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from './pages/CRM/shared/legacy-device-data-cleanup';

@NgModule({
  declarations: [
    AppComponent,
  ],
  bootstrap: [AppComponent],
  imports: [
    BrowserModule,
    BrowserAnimationsModule,
    AppRoutingModule,
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: HttpLoaderFactory,
        deps: [HttpClient],
      },
      defaultLanguage: 'en',
    }),
    ButtonModule,
    LayoutModule,
    ServiceModule,
    CardModule,
    SharedModule,
    ToastModule,
  ],
  providers: [
    provideCrmTextWrap(),
    // What earlier versions kept in the browser, removed once the app starts (the shell runs it from each CRM module).
    provideLegacyDeviceDataCleanup(),
    provideHttpClient(withInterceptorsFromDi()),
    MessageService,
  ]
})
export class AppModule { }