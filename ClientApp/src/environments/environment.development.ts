/** How sign-in works in this build; a production build always uses 'real' (see authMode()). */
export type DevAuthMode = 'real' | 'backend-auto-sign-in';

export const environment = {
  production: false,
  apiUrl: '/api', // مسار نسبي ليتم توجيهه عبر Nginx تلقائياً
  localApiUrl: 'http://localhost:5041',
  cloudApiUrl: 'https://staging.stage.snav.ai',
  localTenant: '4b129e86-895f-4a62-ab0f-ce14bcdc6cbc',
  stagingTenant: 'default',
  // 'backend-auto-sign-in': the API runs with DevAuth__AutoSignInUser (requests without a token are served as that dev
  // user, in localTenant). 'real': sign in through /api/auth/login.
  devAuthMode: 'backend-auto-sign-in' as DevAuthMode,
};

export const env_param = {
  gnav_module: 'CRM',
  module_entity_version: 'v1'
};

export function isLocal(): boolean {
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function getBaseUrl(): string {
  if (environment.production) {
    return environment.apiUrl;
  }
  if (isLocal()) {
    return environment.localApiUrl;
  }
  return environment.apiUrl || window.location.origin;
}

// The tenant is resolved at request time by AuthInterceptor, which replaces this placeholder
// with the signed-in user's tenant (the access token's "tid").
// Services must never hardcode a tenant — they build URLs through getUrl(), which embeds it.
export function getTenant(): string {
  return '__tenant__';
}

export function getUrl(module_entity: string, gnav_module: string = 'CRM'): string {
  const baseUrl = getBaseUrl();
  const tenant = getTenant();

  // إذا كان baseUrl مساراً نسبياً يبدأ أو ينتهي بـ /api، نمنع التكرار مثل /api/api
  if (baseUrl === '/api' || baseUrl.endsWith('/api')) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return `${cleanBase}/${tenant}/${gnav_module}/${module_entity}/${env_param.module_entity_version}/`;
  }

  return `${baseUrl}/api/${tenant}/${gnav_module}/${module_entity}/${env_param.module_entity_version}/`;
}
