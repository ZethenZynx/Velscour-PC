import base from './playwright.config.mjs';
export default { ...base, webServer: undefined, testMatch: '**/live-smoke.spec.mjs', retries: 2, use: { ...base.use, baseURL: process.env.PLAYWRIGHT_BASE_URL || 'https://zethenzynx.github.io/Velscour-PC/' } };
