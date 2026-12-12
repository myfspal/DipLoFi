/// <reference types="vite/client" />

/** Address of the page when the host serves it without a trailing slash; empty otherwise (see vite.config.ts). */
declare const __DIPLOFI_PAGE__: string;

/** True only in the build for www.myfspal.com (DIPLOFI_ANALYTICS=site): see src/analytics.ts. */
declare const __DIPLOFI_ANALYTICS__: boolean;
