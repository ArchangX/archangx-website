interface ImportMetaEnv {
  /** "/api" on Firebase Hosting, a full URL for another host, or empty while the API is not deployed. */
  readonly PUBLIC_API_BASE?: string;
  readonly PUBLIC_FIREBASE_API_KEY?: string;
  readonly PUBLIC_FIREBASE_AUTH_DOMAIN?: string;
  readonly PUBLIC_FIREBASE_PROJECT_ID?: string;
  /** Build the site as of this date (YYYY-MM-DD), to preview date-dependent pages. */
  readonly BUILD_DATE?: string;
  /** "1" on the staging site: shows a test banner and keeps every page out of search engines. */
  readonly PUBLIC_STAGING?: string;
  /** Google Tag Manager container, on the live site only (decision D23). */
  readonly PUBLIC_GTM_ID?: string;
  /** Local demo only: staff token accepted by the API in demo mode (api/.env DEV_ADMIN_TOKEN). */
  readonly PUBLIC_DEV_ADMIN_TOKEN?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
