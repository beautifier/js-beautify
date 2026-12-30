// Playwright configuration for the beautifier.io web page UI tests.
//
// Prerequisites: `npm ci`, then build the page assets (`make js` or
// `./tools/build.sh js` for js/lib, and `node test/generate-tests.js` for the
// in-page "Run the tests" link). Then: `npm run test:ui` (or `make uitest`).
//
// Environment variables:
//   UI_TEST_PORT        port for the static server (default 8123)
//   UI_TEST_CHROMIUM    path to a system Chromium/Chrome to use instead of
//                       the Playwright-managed browser
const path = require('path');
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.UI_TEST_PORT || 8123);
const ROOT = path.resolve(__dirname, '..', '..');
const isCI = !!process.env.CI;

module.exports = defineConfig({
  testDir: __dirname,
  outputDir: path.join(ROOT, 'build', 'ui-test-results'),
  timeout: 15000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ?
    [['list'], ['github'], ['html', { outputFolder: path.join(ROOT, 'build', 'ui-test-report'), open: 'never' }]] :
    [['list'], ['html', { outputFolder: path.join(ROOT, 'build', 'ui-test-report'), open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:' + PORT + '/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{
    name: 'chromium',
    use: Object.assign({}, devices['Desktop Chrome'], process.env.UI_TEST_CHROMIUM ? {
      launchOptions: { executablePath: process.env.UI_TEST_CHROMIUM }
    } : {})
  }],
  webServer: {
    // `serve` is already a devDependency (used by `make serve`).
    command: 'node ' + JSON.stringify(require.resolve('serve/build/main.js')) +
      ' -L -n --no-port-switching -l tcp://127.0.0.1:' + PORT + ' .',
    cwd: ROOT,
    url: 'http://127.0.0.1:' + PORT + '/package.json',
    reuseExistingServer: !isCI,
    timeout: 30000
  }
});
