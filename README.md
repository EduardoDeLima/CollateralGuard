# CollateralGuard

**Bitcoin Borrowing Liquidation Monitor, On-Chain Wallet Watcher & Margin-Call Alert System**

CollateralGuard helps Bitcoin borrowers know the exact BTC spot price at which their loans will trigger a margin call or liquidation—and notifies them via **Telegram** and **Email** before danger zones are reached. It supports both manual CeFi/DeFi loan entries and automated on-chain wallet tracking across **Ethereum, Arbitrum, Base, Polygon (Aave v3 / WBTC / cbBTC)** and **Bitcoin Mainnet**.

---

## Key Features

### 1. Live Bitcoin Spot Price & Interactive Stress-Test Simulator
- **Resilient Spot Feed:** Fetches live BTC/USD market data with automatic fallback across **CoinGecko**, **Coinbase Exchange**, and **Binance** (15-second server cache).
- **30-Minute Automatic Refresh:** Automatically updates live Bitcoin prices every 30 minutes (48 updates/day) while open, with an instant **Refresh Spot** button whenever you want an immediate reading.
- **Stress-Test Simulator:** Drag the BTC price slider or click `-10%`, `-20%`, and `-30%` drawdown presets to preview how every loan's LTV, Health Factor, and status changes under sharp market drops.
- **Bitcoin Price Threshold Ladder:** Visualizes every loan's exact liquidation and margin call zones side-by-side against live or simulated BTC spot price.

### 2. Exact Liquidation & Margin-Call Math
CollateralGuard computes exact thresholds deterministically from your collateral, borrowed USD debt, and lender LTV parameters:

$$\text{Liquidation BTC Price} = \frac{\text{Borrowed USD}}{\text{Collateral BTC} \times (\text{Liquidation LTV \%} / 100)}$$

$$\text{Margin Call BTC Price} = \frac{\text{Borrowed USD}}{\text{Collateral BTC} \times (\text{Margin Call LTV \%} / 100)}$$

$$\text{Health Factor} = \frac{\text{Collateral Value USD} \times (\text{Liquidation LTV \%} / 100)}{\text{Borrowed USD}}$$

- **Built-In Lender Presets:** Aave v3, Morpho, Compound v3, Ledn, Coinbase, Strike, and Custom thresholds.
- **Safety Remediation Planner:** Enter a safer target liquidation price to calculate the exact **USD debt repayment** or **additional BTC collateral** required.
- **Interest Accrual Drift:** Projects how compounding borrow APY raises your exact margin call and liquidation prices over 30, 90, 180, and 365 days.

### 3. On-Chain Wallet Watcher
Follow specific public wallet addresses to track BTC collateral and debt snapshots directly from public blockchain endpoints:
- **EVM Chains (Ethereum, Arbitrum, Base, Polygon):** Queries canonical **Aave v3 Pool** `getUserAccountData(address)` for collateral USD, debt USD, liquidation threshold, and Health Factor, plus ERC-20 `balanceOf` for WBTC, aWBTC, and cbBTC.
- **Bitcoin Mainnet:** Queries confirmed and mempool balances via **Mempool.space**.
- **One-Click Tracking:** Auto-sync or promote any watched wallet directly into your Monitored Positions dashboard.

### 4. Telegram & Email Alerts
- Configure per-position proximity warning buffers and repeat-alert cooldowns.
- Send formatted plain-text Telegram Bot notifications and sanitized HTML emails via **Google/Gmail SMTP** or **Resend**.
- Maintains an append-only **Alert Dispatch Log** recording every warning, margin call, liquidation breach, and test alert.

> **Background Monitoring Note:** Currently, automatic 30-minute live price checks and breach alerts run while the app is open in your browser. If you need 24/7 headless alerts with your browser closed, you can pair a server-side check endpoint with a scheduler such as Google Cloud Scheduler or cron-job.org.

---

## Architecture & Engineering Methodology

CollateralGuard is built following **Hexagonal Architecture (Ports & Adapters)**, **Test-Driven Development (TDD)**, and **Clean Code** principles:

```text
                       ┌──────────────────────────────────────┐
                       │         Primary Adapters             │
                       │  React UI / Hooks   Express HTTP API │
                       └──────────────────┬───────────────────┘
                                          │ Inbound Ports
                                          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     PURE APPLICATION & DOMAIN CORE (src/core)                │
│  Zero imports of React, Express, Firebase, Nodemailer, fetch, or env vars    │
│                                                                              │
│  • Domain Entities, Value Validators, Exact Liquidation Math, Seed Factory   │
│  • Use Cases: FetchBtcMarketPrice, InspectWallet, DispatchAlert,             │
│               EvaluatePortfolioBreaches, ManagePosition, FollowWallet        │
└─────────────────────────────────────────┬────────────────────────────────────┘
                                          │ Outbound Ports
                                          ▼
                       ┌──────────────────────────────────────┐
                       │         Secondary Adapters           │
                       │  Firestore • LocalStorage • CoinGecko│
                       │  Aave v3 RPC • Mempool • Telegram    │
                       │  Gmail SMTP / Resend • Firebase Auth │
                       └──────────────────────────────────────┘
```

### Project Structure

```text
├── server.ts                         # Minimal server bootstrapper (composition root + Vite/static)
├── firestore.rules                   # Strict per-user Firestore security rules
├── firestore.rules.test.ts           # Automated security-rule verification suite
├── src/
│   ├── core/                         # Pure Hexagon (100% framework-free, verified by architecture test)
│   │   ├── domain/                   # Entities, errors, validators, riskCalculator, alertMessageFormatter
│   │   ├── ports/inbound/            # Driving use-case interfaces
│   │   ├── ports/outbound/           # Driven SPI interfaces (persistence, feeds, RPC, auth, alerts)
│   │   └── application/              # Application use cases
│   ├── adapters/
│   │   ├── inbound/http/             # Express HTTP router & auth/error translation
│   │   └── outbound/                 # Auth verifier, RPC, market feeds, Telegram/Email, Firestore/LocalStorage
│   ├── composition/                  # Server & Client dependency-injection containers
│   ├── presentation/hooks/           # React workspace hook bridging UI to use cases
│   ├── components/                   # Focused presentation views & charts
│   └── tests/                        # TDD suite (architecture boundary, domain, use cases, HTTP & JWT adapters)
```

---

## Security & Data Privacy

- **Local Mode vs. Cloud Sync:** Visitors can explore the dashboard, stress-test simulator, and calculator immediately in local browser storage without creating an account. Signing in with Google enables private Firestore cloud sync, on-chain wallet scanning, and live alert delivery.
- **What Is Stored in Firestore (Signed-In Users Only):**
  - `users/{uid}/positions` — Loan label, protocol/network, optional public wallet address, BTC collateral, USD debt, LTV thresholds, alert buffer, APY, and timestamps.
  - `users/{uid}/wallets` — Wallet label, public EVM/BTC address, network, auto-sync toggle, and last synced balances/health snapshot.
  - `users/{uid}/alertConfig/settings` — Telegram/Email toggles, Chat ID, destination email, default warning buffer, and cooldown minutes.
  - `users/{uid}/alertLogs` — Append-only history of dispatched alerts (position name, severity, channel, BTC/liquidation prices, summary message, timestamp).
- **What Is Never Stored:** No wallet private keys, seed phrases, Telegram bot tokens, or SMTP/email API keys are ever stored in Firestore or exposed to the browser.
- **Server-Side Safeguards:**
  - Protected endpoints (`POST /api/wallets/inspect`, `POST /api/alerts/dispatch`) verify Google-signed **Firebase ID tokens (RS256)** and require a verified email.
  - Per-user sliding-window rate limiting prevents abuse of RPC and alert quotas.
  - All external RPCs, price feeds, and webhook URLs are strictly allowlisted server-side.
  - Strict Firestore rules isolate every document to its verified owner (`request.auth.uid`) and enforce schema, type, and append-only invariants.

---

## Local Development & Self-Hosting

### Prerequisites
- **Node.js 20+**
- A **Firebase project** with **Firestore** and **Google Authentication** enabled (for cloud sync and authenticated API routes)

### 1. Clone & Install

```bash
git clone <your-repository-url>
cd collateralguard
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (`.env*` files are gitignored and will never be committed):

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Optional | Bot token from Telegram `@BotFather` for live Telegram alerts. If omitted, Telegram alerts run in preview/simulated mode. |
| `RESEND_API_KEY` | Optional | API key from [Resend](https://resend.com) for live email delivery (takes precedence over SMTP if set). |
| `SMTP_HOST` | Optional | SMTP server hostname (e.g. `smtp.gmail.com` for Google/Gmail). |
| `SMTP_PORT` | Optional | SMTP port (`465` for SSL/TLS or `587` for STARTTLS). Defaults to `587`. |
| `SMTP_USER` | Optional | SMTP username / email address. |
| `SMTP_PASS` | Optional | SMTP password (for Gmail, use a 16-character **Google App Password**). |
| `SMTP_FROM` | Optional | Sender address shown in alert emails (defaults to `SMTP_USER`). |

#### Setting Up Telegram Alerts
1. Message **@BotFather** on Telegram, send `/newbot`, and copy the HTTP API token into `TELEGRAM_BOT_TOKEN`.
2. Start a chat with your new bot, then message **@userinfobot** to retrieve your numeric **Chat ID** and paste it into the app's **Alert Rules** tab.

#### Setting Up Google / Gmail SMTP
1. Enable **2-Step Verification** on your Google account.
2. Open **Google Account → Security → App passwords** (`myaccount.google.com/apppasswords`) and generate a 16-character App Password.
3. Set in `.env` (or your hosting provider's Secrets panel):
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=youraddress@gmail.com
   SMTP_PASS=xxxx xxxx xxxx xxxx
   SMTP_FROM=youraddress@gmail.com
   ```
   *(Gmail allows ~500 emails/day on personal accounts and ~2,000/day on Google Workspace. For higher public volume, use `RESEND_API_KEY` with a verified sending domain.)*

### 3. Configure Firebase for Self-Hosting
`firebase-applet-config.json` is gitignored so each deployment uses its own Firebase project:
1. Copy the template and fill in your Firebase Web App config (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`):
   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```
2. Restrict your Firebase Web API key's HTTP referrers in Google Cloud Console to your hosted domain.
3. Deploy `firestore.rules` to your Firestore database.

### 4. Run, Test & Build

```bash
# Start full-stack dev server (Express API + Vite frontend on http://localhost:3000)
npm run dev

# Run the complete TDD test suite (39 tests: architecture boundary, domain math, use cases, HTTP/JWT adapters, Firestore rules)
npm test

# Type-check with TypeScript
npm run lint

# Build for production & start
npm run build
NODE_ENV=production npm start
```

---

## Disclaimer

CollateralGuard is an informational monitoring and calculation tool. Protocol liquidation mechanics, oracle feeds, interest rates, and network latency can vary across lenders and market conditions. Always verify loan health directly with your lending protocol or custodian before making financial decisions.
