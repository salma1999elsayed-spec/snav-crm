import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';

// Sign-in is the app's own (AuthService, /api/auth/*): a token is never taken from the URL.
platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => console.error(err));
