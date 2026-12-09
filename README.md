# Conditional Mandi

Conditional Mandi helps an FPO coordinator assemble a shared produce shipment around the buyer’s minimum volume, individual farmer payout floors, pickup windows, and payment terms. Each proposal shows reported stock, compatible stock, and the amount accepted for the current terms.

## Run the sample

Use Node.js 22 or later. The demo starts a disposable PostgreSQL server and applies the repository migrations. A PostgreSQL server or Gemini credentials are optional for local exploration.

```sh
npm ci
npm run demo
```

Open [the local shipment desk](http://127.0.0.1:3000) and choose **Open sample workspace**. Each browser gets a separate workspace. The sample role picker switches between known synthetic actors and uses the same server commands as an invitation-based workspace.

1. In **Build a proposal**, calculate the four confirmed lots at ₹28/kg. The 520 kg group meets the buyer minimum, and Bhaskar’s net is ₹140 below his minimum. The 380 kg member-compatible composition falls short of the buyer minimum.
2. Calculate at ₹29/kg and publish. In **Agreements**, switch to Anita, Bhaskar, Chhaya, Datta, and the buyer to accept. Switch back to Meera and confirm a carrier booking.
3. As Chhaya, withdraw her 120 kg lot in **Produce lots**. As Meera, open the invalidated agreement and preview revised terms at ₹29/kg. The shipment is 100 kg short and Bhaskar is ₹84 below his minimum.
4. As Esha, confirm the replacement lot. As Meera, recalculate the revision at ₹29/kg, then at ₹29.08/kg. Publish the feasible repair and collect current approvals from Anita, Bhaskar, Datta, Esha, and the buyer.
5. Record the carrier booking and handover. As the buyer, record accepted delivery weight and report payment to the FPO. As Meera, confirm the FPO receipt and report the farmer payouts. Each farmer confirms their own receipt. At full weight, the invoice is ₹14,540 and the farmer payouts total ₹13,000.
6. In **Market and buyers**, compare dated MSAMB observations and buyer quotes. Use the buyer and reviewer roles to exercise evidence submission and review. The app labels sample evidence and preserves market observation dates and original units.

## Configure Gemini

Copy `.env.example` to `.env.local`. Set `GEMINI_API_KEY` and `GEMINI_MODEL` to a model that supports structured outputs for your account. The key is server-side.

```sh
npm run gemini:smoke
```

**Draft fields with Gemini** quotes supporting phrases and leaves ambiguous quantity, price basis, and payment details unresolved. A farmer verifies the resulting draft. **Ask Gemini for next steps** uses engine-checked facts and dated observations. The app validates the returned action and source IDs and displays the authoritative amounts separately. Without credentials, both paths offer a clear error and manual entry and calculations are available.

## Use a persistent PostgreSQL database

Set `DATABASE_URL` in `.env.local` or in the shell. The connection needs access to a dedicated PostgreSQL database. Apply migrations before building or serving.

```sh
npm run db:migrate
npm run build
npm start
```

The standalone Node server uses `PORT` and `HOSTNAME`. Use the runtime environment for those values, database connectivity, and Gemini credentials. Behind a reverse proxy set `APP_ORIGIN` to the exact HTTPS origin. The Dockerfile packages the standalone server for a platform such as Cloud Run. The database and schema migration run independently of the web container.

### Cloudflare Workers demo

Use Wrangler with a PostgreSQL connection URL. Apply `npm run db:migrate` with the target database URL before deploying. Store `DATABASE_URL` in Wrangler as a secret, or pass a local ignored JSON secrets file containing that key on the first deploy.

```sh
npm run cf:build
npx wrangler deploy --secrets-file .local/cloudflare-secrets.json
```

The Workers configuration uses an isolated demo mode and opens a new PostgreSQL pool for each request. If the connection belongs to a temporary Prisma Postgres database, the hosted demo depends on that database’s lifetime.

For a workspace with separate identities, provision a JSON file with a workspace name and an array of actors. Actor roles are `coordinator`, `farmer`, `buyer`, and `reviewer`.

```sh
npm run db:provision -- path/to/workspace.json
npm run db:provision -- existing-actor-uuid
```

Provisioning prints each actor’s one-time invitation privately in the operator’s terminal. Actors redeem their own invitation in **Join with an invitation**. Sample role switching is available only in sample workspaces.

## Verify a build

```sh
npm run typecheck
npm run coverage
npm run build
npx playwright install chromium
npm run test:e2e
npm run gemini:smoke -- --optional
npm run --silent evidence
```

GitHub Actions runs the browser tests against the production build. Open `verification/summary.md` for the measured component, browser and coverage results, and `verification/release-evidence.json` for the revision, inputs and benchmarks. CI retains the reports and enforces the release gates. The Gemini smoke report records the result of calling the configured model.

- [Domain rules and exact arithmetic](src/domain/engine.ts)
- [PostgreSQL commands and authorization](src/server/commands.ts)
- [Readiness and carrier booking](src/server/agreements.ts)
- [Delivery, payment and disputes](src/server/fulfilment.ts)
- [Proof by requirement and release limitations](docs/verification.md)
- [Original product specification](conditional_mandi_e2e_plan.md)
