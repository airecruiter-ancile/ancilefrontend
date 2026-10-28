/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_AUTH_LOGIN_URL?: string;
  readonly VITE_PUBLIC_APP_NAME?: string;
  readonly VITE_PUBLIC_APP_VERSION?: string;
  readonly VITE_PUBLIC_ENV?: 'local' | 'development' | 'uat' | 'production';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
