// Visit statistics through Google Tag Manager (decision D23). PUBLIC_GTM_ID is set at build time for the live site only;
// without it there is no banner, no Google script, and the privacy policy says so.
export const GTM_ID: string = import.meta.env.PUBLIC_GTM_ID ?? "";
