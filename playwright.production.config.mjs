import base from './playwright.config.mjs';
if (!process.env.VELSCOUR_TEST_ARTIFACT) throw new Error('Set VELSCOUR_TEST_ARTIFACT to a stamped Pages build before running production browser tests.');
export default { ...base, use: { ...base.use, baseURL: 'http://127.0.0.1:4173/Velscour-PC/' } };
