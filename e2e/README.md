# DhanSetu Playwright E2E Test Suite

Run automated desktop & mobile checks whenever you update the app.

## First-Time Setup
```powershell
cd e2e
npm install
npx playwright install chromium
```

## Run Tests
Make sure the frontend (`web/`) is running at `http://localhost:5173` (or override `BASE_URL`):

```powershell
# Run public auth & responsive smoke tests
npm test

# Run against live Amplify deployment
$env:BASE_URL="https://dhansetu.amplify.app"; npm test

# Include authenticated Overview, Exports & Lifestyle checks
$env:TEST_USERNAME="<username>"; $env:TEST_PASSWORD="<password>"; npm test

# Interactive UI runner
npm run test:ui
```

Keep adding new specs in `e2e/tests/` whenever you add major features.
