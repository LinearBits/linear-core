interface ImportMetaEnv {
  readonly VITE_API_SERVER_URL?: string;
  readonly PROD?: boolean | string;
}

interface ImportMeta {
  readonly env?: ImportMetaEnv;
}
