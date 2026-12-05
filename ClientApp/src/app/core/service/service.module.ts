import {APP_INITIALIZER, NgModule, Optional, SkipSelf} from '@angular/core';
import { HTTP_INTERCEPTORS } from "@angular/common/http";
import { LanguageService } from './language.service';
import { AuthService } from './auth.service';
import { ErrorHandlerInterceptor } from '../interceptor/error-handler.interceptor';
import { AuthInterceptor } from '../interceptor/auth.interceptor';
import { LoadingService } from './loading.service';
import { LoadingInterceptor } from '../interceptor/LoadingInterceptor';
import { DevUserSwitchService } from './dev-user-switch.service';


@NgModule({
  imports: [
  ],
  declarations: [],
  providers: [
    LanguageService,
    LoadingService,
    // Resume a stored sign-in before the first navigation, so the route guards see it.
    {provide: APP_INITIALIZER, useFactory: (auth: AuthService) => () => auth.restore(), deps: [AuthService], multi: true},
    // Development only: switch this tab back to the dev user it had picked in the user menu (e.g. admin).
    {provide: APP_INITIALIZER, useFactory: (devUsers: DevUserSwitchService) => () => devUsers.restore(), deps: [DevUserSwitchService], multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: LoadingInterceptor, multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: ErrorHandlerInterceptor, multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true},

  ]
})
export class ServiceModule {

  constructor(@Optional() @SkipSelf() parentModule: ServiceModule) {
    if (parentModule) {
      throw new Error(`${parentModule} has already been loaded. Import Services module in the AppModule only.`);
    }
  }

}
