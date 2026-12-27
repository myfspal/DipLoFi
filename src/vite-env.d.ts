/// <reference types="vite/client" />

/** Address of the page when the host serves it without a trailing slash; empty otherwise (see vite.config.ts). */
declare const __DIPLOFI_PAGE__: string;

/** True only in the build for www.myfspal.com (DIPLOFI_ANALYTICS=site): see src/analytics.ts. */
declare const __DIPLOFI_ANALYTICS__: boolean;

/** True only in a review build (DIPLOFI_TEST=1): adds src/support/testPanel.ts. */
declare const __DIPLOFI_TEST__: boolean;

/** v5 WO-0.1: package.json's version, the short commit hash and the build date (YYYY-MM-DD), set in vite.config.ts. */
declare const __APP_VERSION__: string;
declare const __GIT_SHA__: string;
declare const __BUILD_DATE__: string;
