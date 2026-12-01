# Brand consistency monitor

Round Two. One screen that collects pages. The Brand Agent compares each page with the Brand Hub and raises one flag per problem. The open case numbers those flags so the count matches the list.

The app is a Next.js prototype with clean architecture under `src/Backend` and `src/Frontend`. Wilmer: start at `src/Frontend/Features/App/bootstrap.js` (UI) and `src/Backend/Services/` (judgment). Brand Hub, Brand Agent, the design-system MCP, and the closed systems behind the country score are not connected. The code marks each one as a stand-in.

GitHub and Databricks can exchange this repo both ways. A push here is pulled into a Databricks Git folder. A commit there can be pushed back. Collected pages and scores live in Databricks tables, not in the git files. A pull brings this repo. It does not start the model or the send. The steps after the pull are under **After you pull this into Databricks**.

Layer rules live in `rules/backend-architecture.mdc` and `rules/frontend-architecture.mdc`. Call direction: `Controller → Service → Repository → Persistence`. The UI talks to the Backend only through `src/Frontend/Api/` and `/api/*`.

## What a coder walks through

| Step | File | What it does |
| --- | --- | --- |
| Brand Hub | `src/Backend/Services/BrandHubService.js` | The correct Alfa Laval version. Today this is a stand-in: pretend brand book + public product catalogue. When their hub connects, only this service changes. |
| Brand book | `data/brand-book.json` + `BrandBookRepository.js` + `al.json` | Voice and claims in brand-book.json; palette from the Digital Design System (`data/al.json`). The Brand Agent and the Brand Hub panel both read the merged book. |
| Design system | `data/al.json` → `npm run tokens:al` → `src/app/al-tokens.css` | Real Alfa Laval UI tokens (color, radius, space, stroke, font). Drives the screen look only. |
| Catalogue | `src/Backend/Domain/CatalogueMatching.js` + `ProductCatalogueRepository.js` | Loads `data/products.json` (375 product pages) and finds which product names appear in a text. |
| Collect | `src/Backend/Repositories/PageRepository.js` | Loads `data/sources.json`, plus `data/reddit-live.json`, `data/social-live.json`, and `data/competitors-live.json` when present. Each record is one found page: speaker, channel, country, site, text, colors, logo facts. |
| Reddit | `npm run collect:reddit` → `scripts/collect-reddit.mjs` | One-shot collect for `"Alfa Laval"`. Tries public Reddit search.json, then Pullpush archive if blocked. Writes `data/reddit-live.json`. No API keys. |
| Competitors | `npm run import:competitors` → `data/competitors-live.json` | Imports Danfoss + GEA social xlsx. Side-by-side engagement/topics vs Alfa social; tone (language) only — not Brand Hub product checks. Queue stays Alfa-only until you open Competitors. |
| Brand Agent | `src/Backend/Services/BrandAgentService.js` | Judges one page. Returns On brand, Review, or Mismatch, plus one reason per flag. Today the local check is the stand-in. |
| Check | `src/Backend/Services/PageAnalysisService.js` | The stand-in judgment: claims, logo, color, language. Competitor brands are language-only. |
| Score | `src/Backend/Services/ScoringService.js` | On brand in total, and per country (Alfa pages only). Also `score.competitors` for Alfa / Danfoss / GEA social. Review does not pass. |
| API | `src/app/api/scan`, `src/app/api/genie` | Thin Next.js routes that call Backend Controllers. |
| Show | `src/Frontend/Features/Dashboard/` | Draws the score, the source counts, the queue, and the open case. It numbers the flags. It does not decide the verdict. |
| Notify | `src/Frontend/Features/Alerts/` | The bell. Kim adds people and their addresses. The header of that file is the Databricks send. |
| Genie | `src/Backend/Services/GenieQueryService.js` + `src/Frontend/Features/Genie/` | Server answers; the panel only draws `{ text, columns, rows, note }`. |

The design system is the look of the screen only. Tokens come from `data/al.json` (Alfa Laval Digital Design System) into `src/app/al-tokens.css` (`npm run tokens:al`), then `src/app/dashboard.css` consumes the aliases. It is not one of the checks.

`src/app/page.js` is the shell. Styles follow `al.json`: night `#0B1128`, ocean `#0068FF`, stone paper `#EEEEEC`, semantic success/warning/critical for verdicts, Roboto as the public fallback for the proprietary Alfa Laval face. The Brand Hub card opens the brand book (voice/claims from `data/brand-book.json`, palette from `data/al.json`).

## A collected page

```json
{
  "id": "distributor-compabloc",
  "origin": "seeded",
  "channel": "website",
  "sourceType": "Distributor page",
  "speaker": "distributor",
  "country": "United States",
  "site": "northlineprocess.com",
  "title": "Northline Process — Compabloc offer",
  "url": "https://example.com/northline-compabloc",
  "text": "The words on the page",
  "colors": ["#E87722"],
  "logo": { "present": true, "stretched": true, "color": "#E87722", "lockup": "recolored" }
}
```

`origin` is `live` (copied on 18 Nov 2026) or `seeded` (written so the result is obvious). `lockup` is `official-wordmark`, `recolored`, `old-wordmark`, or `missing`. `logo.ground` is the measured blue behind the logo. `logo.image` is a file under `assets/` shown beside the Brand Hub logo when that check fails.

A collected row stays marked **New** until Kim clicks it. The mark is shaded, bold, and labeled. This browser remembers the click. A page added later shows **New** again. Opening the case on load does not clear it. Urgent and In progress are not on the screen until Kim asks for them.

`speaker` is the source group on the screen, under **On brand by source**. It is not a person talking. Use only `alfa-laval`, `distributor`, `partner`, `website`, or `social`. A partner is a company that works with Alfa Laval and is not their own site and not a distributor. Partners are still checked. Do not mark one on brand because of the relationship.

Add a page by appending to `data/sources.json`. Set `speaker`. The analyzer and the dashboard do not need a code change. For Round Two, Reddit search is the approved social feed: run `npm run collect:reddit` to write `data/reddit-live.json`, then Scan. The LinkedIn rows in `sources.json` stay as `seeded` examples. Social posts are judged for language, and for claims only when a Brand Hub product is named; logo and colour are not checked on social.

Competitor social: run `npm run import:competitors` (Danfoss + GEA workbooks under `data/`), then Scan. Main KPIs and the queue stay Alfa Laval; the Competitor social strip compares posts, likes/comments, topics, and tone pass rate.

`url` is what Kim clicks. A real `https` address becomes a link on the row and in the open case. `example.com` is a written sample and is not linked.

The bell at the top right is where Kim sets alerts. He adds a person, then that person's email, Teams, Slack, Discord, Google Chat, or another webhook. The same person can have all of them. He then adds the next person, so several people can each receive the same kinds of alert. Chat tools take the webhook address that tool gives you, not a username. Every address has its own timing: immediately, hourly, daily, or weekly, and an optional reminder if the page is still unopened. The addresses stay in this browser under `brand-check-alerts`. The screen does not send them.

## Connect the send

Wilmer and Riman: the steps are in the header of `src/Frontend/Features/Alerts/alerts.js`. Short version:

The screen is the form. Databricks sends. A workspace admin adds one notification destination per address under Settings, Notifications. Email, Slack, and Teams are destination types, and Databricks writes those messages. Discord and Google Chat are not, so a Job posts those.

A SQL Alert has one schedule. Make one alert per cadence (15 minutes, hourly, daily at 08:00 Europe/Stockholm, Monday 08:00) and subscribe only the destinations on that cadence. The mismatch query is `verdict = 'mismatch'` and `opened_at` is empty. A second query covers Review, and only people who chose "Mismatch or Review" subscribe to it. Leave retrigger off.

Reminders are a daily Job, not the alert retrigger. `1d` and `3d` send once. `daily-until-open` sends each day until the queue click sets `opened_at`. The click today only fills `brand-check-seen` in the browser. Point that click at the finding row or the alert keeps firing.

The SQL Alert webhook payload is an alert state change. It does not include the page rows. Put the page title and the first reason in the alert's custom subject and body for email, Slack, and Teams. Do not commit a webhook.

## The four checks

The Brand Agent writes every reason. The comparison is the Brand Hub, not Alfa Laval’s public website. Each failed item is its own flag. The case numbers them 1, 2, 3 in the same order as the count on the row.

1. **Claims.** Numbers like `10 times`, `90%`, `60 bar`, plus phrases in the brand book. A claim passes only when the Brand Hub entry for that product already says it. Each missing claim is one flag.
2. **Logo.** A reseller’s own logo is not a miss. The Alfa Laval logo is checked when the page shows it. Stretched, old, or recolored marks each fail on their own. Navy `#0B1128` and white pass. A missing logo fails only on Alfa Laval’s own site. `logo.ground` is the blue behind the letters. Element’s letters match and are white. The mismatch is the field `#11387F`, which is 96 away from navy `#0B1128`. The limit is 80. When the check fails and `logo.image` is set, the case shows that file beside the Brand Hub logo.
3. **Color.** Fills are checked against the Brand Hub on Alfa Laval’s own pages. A reseller’s own button color is not a miss. The color of an Alfa Laval logo is the logo check.
4. **Language.** Words such as “cheapest” and “game-changer” are a review, not a broken fact. Each word is one flag.

A high flag makes a **Mismatch**. Only language flags make a **Review**. No flags means **On brand**.

## If Friday is a yes

The screen already has a slot for each approval:

| Approval | Where it plugs in | What the screen says today |
| --- | --- | --- |
| Brand Hub is the correct version | `data/brand-book.json` + `BrandHubService.js` | Stand-in. Pretend brand book for guidelines; public catalogue for product pages. Open the Brand Hub card to read the book. |
| Brand Agent returns On brand, Review, or Mismatch, with one reason per flag | `src/Backend/Services/BrandAgentService.js` | Stand-in. The four checks fill the same answer. The case numbers the flags. |
| Design system is only the look | `src/app/dashboard.css` | Already the look. It is not a check. |
| Score is the share that passed, in total and per country | `src/Backend/Services/ScoringService.js` | Passed of total on the blue tile, and the same split on each country chip. Review does not pass. |
| On brand by source | `speaker` on each row in `data/sources.json` | Alfa Laval site, Distributors, Partners, Other websites, Social. The strip shows passed of total for each. |
| Social only from an approved feed | `npm run collect:reddit` → `data/reddit-live.json` | Reddit search is the Round Two approved feed. Live rows show on the Social card. LinkedIn rows stay seeded examples. |
| Genie answers from the tables | `askGenie()` in `GenieQueryService.js` + Terraform `databricks_genie_agent` | Live when `DATABRICKS_GENIE_SPACE_ID` is set (terraform output `genie_agent_id`). Otherwise keyword stand-in over this run + `data/downloads.json`. |

## After you pull this into Databricks

Wilmer and Riman: do these in order. The GitHub page keeps working as the prototype while you do them. Leave `verdict`, `checks`, and `flags` in the shape `dashboard.js` already reads.

The model list the team was sent, 20 Nov 2026:

https://docs.databricks.com/aws/en/machine-learning/model-serving/foundation-model-overview

That page is the menu of models. A name on the page can still be missing in this workspace. Open Unity Gateway and confirm the service exists, and that you can query it, before you write the job. Use a `system.ai` model on pay-per-token. This batch is small. Do not reserve provisioned throughput.

Call the model with `ai_query` from a SQL warehouse that supports AI Functions, or from a Job on Databricks Runtime 15.4 LTS or newer. Classic SQL warehouses cannot run `ai_query`.

### 1. Load what this repo already collected

Automate this step with Terraform (create catalog / schema / volume / empty tables) then Ansible (upload assets and reload seed rows). Manual mapping:

| Load this | Into | Why |
| --- | --- | --- |
| `data/brand-book.json` | `team_alfa_laval_kim.brand_monitor.guidelines` | Pretend brand book (palette, logo, voice, claims). Demo stand-in until the real hub connects. |
| `data/products.json` | `team_alfa_laval_kim.brand_monitor.hub_products` | Product pages stand-in. 375 pages copied from alfalaval.com on 18 Nov 2026. The real hub, when Gautam connects it, replaces `BrandHubService` only. |
| `data/sources.json` | `team_alfa_laval_kim.brand_monitor.pages` | The found pages. `speaker`, `origin`, `country`, `text`, and `logo` stay as they are. |
| `public/assets/alfa-laval-logo.svg` and `public/assets/found/` | `/Volumes/team_alfa_laval_kim/brand_monitor/assets/` | The Brand Hub logo, the Element plaque, and the written stretched-logo example. The vision step reads these files. |

**Provision (Terraform)** — uses existing catalog `team_alfa_laval_kim`, then creates schema `brand_monitor`, managed volume `assets`, empty Delta tables, Reddit Job notebooks, the scheduled Job, and the **Brand Monitor Genie agent** (`databricks_genie_agent` on `findings` + `pages`). Needs `USE CATALOG` + create schema/table rights on that catalog (not `CREATE CATALOG` on the metastore). The PAT also needs a **`jobs`** scope to create/run `brand-monitor-reddit` and Genie entitlements (Assistant enabled; Pro/Serverless warehouse). In addition to `sql` / Unity Catalog / `files` as before.

```bash
export DATABRICKS_HOST=https://<workspace-host>
export DATABRICKS_TOKEN=<pat-or-sp-token>
# Required for unified hosts (value of o= in the workspace URL):
export DATABRICKS_WORKSPACE_ID=<workspace-id>
export DATABRICKS_WAREHOUSE_ID=<sql-warehouse-id>

cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # optional overrides
terraform init
terraform apply -var="warehouse_id=$DATABRICKS_WAREHOUSE_ID"

# Wire the app (local .env and Databricks App):
export DATABRICKS_GENIE_SPACE_ID="$(terraform output -raw genie_agent_id)"
```

If apply fails with `required scopes: genie-agents`, regenerate the PAT with that scope (or all-apis), update `.env`, then re-run:

```bash
node scripts/terraform-with-dotenv.mjs apply -auto-approve \
  -target=databricks_directory.genie \
  -target=databricks_genie_agent.brand_monitor
```

**Load seed (Ansible)** — stages JSONL, copies logos + JSONL into the volume, truncates and reloads the three tables so Genie and Scan have rows. Ansible does **not** create the Genie agent (Terraform owns that). Needs the Databricks CLI on `PATH` and a SQL warehouse that can read Volumes.

```bash
export DATABRICKS_HOST=https://<workspace-host>
export DATABRICKS_TOKEN=<pat-or-sp-token>
export DATABRICKS_WORKSPACE_ID=<workspace-id>
export DATABRICKS_WAREHOUSE_ID=<sql-warehouse-id>

cd infra/ansible
ansible-playbook playbook.yml
```

On Windows (Ansible may fail), use the SDK loader instead:

```bash
# same DATABRICKS_* env as above
python infra/ansible/scripts/load_seed.py
```

Re-running replaces seed rows (truncate + insert). Optional: set `INCLUDE_REDDIT=true` for the Python loader, or `-e include_reddit=true` for Ansible, to merge `data/reddit-live.json` into `pages`. When present, `data/social-live.json` and `data/competitors-live.json` (from `npm run import:social` / `import:competitors`) are merged into `pages` as well. Volume logo upload needs PAT scope `files`. Do not commit tokens or `*.tfvars`.

App source deploy uses Terraform (UC + Job + Genie) + Ansible seed + `npm run seed:findings` + `npm run deploy:app` (Databricks CLI). Do not use ad-hoc Python upload scripts.

`origin` `live` was copied on 18 Nov 2026, or pulled by `collect:reddit`. `origin` `seeded` was written so the miss is obvious. Keep that column.

### Production Reddit Job (scheduled)

Production freshness comes from Databricks Job **`brand-monitor-reddit`**, not from the UI Scan button. Scan only reads gold `findings`.

| Piece | Location |
| --- | --- |
| Notebooks | `/Hackathon/Teams/team-alfa-laval-kim/brand-check/lakeflow-reddit/` (`brand_common`, `collect_reddit`, `judge_social`) from [`infra/databricks/jobs/`](infra/databricks/jobs/) |
| Terraform Job | [`infra/terraform/job.tf`](infra/terraform/job.tf) — serverless tasks, daily **08:00 Europe/Stockholm** (`0 0 8 * * ?`) |
| Collect | Public Reddit `search.json` then Pullpush; query `"Alfa Laval"`; **MERGE** into `pages` on `id` (Reddit rows only; no full-table truncate) |
| Judge | Stand-in social rules (language; claims only when a hub product is named; no logo/color) → **MERGE** into `findings` on `page_id`, **preserving** `opened_at` / opened `status` |
| Manual run | After PAT has `jobs`: `python infra/databricks/run_reddit_job.py --wait` or **Run now** in the Jobs UI |

**Bootstrap once** (laptop truncate/reload — not what the Job does):

```bash
npm run collect:reddit
INCLUDE_REDDIT=true python infra/ansible/scripts/load_seed.py
npm run seed:findings
```

If `terraform apply` fails with `required scopes: jobs`, regenerate the PAT with **Jobs** (or all-apis), update `.env`, and re-apply. Notebooks may already exist; the Job resource is what needs that scope.

### 2. Three model calls, then one findings table

**Hackathon shortcut (done in-repo):** Terraform creates `brand_monitor.findings`. Seed gold rows from the stand-in judge:

```bash
# after load_seed / tables exist
npm run seed:findings
```

That truncates and reloads `team_alfa_laval_kim.brand_monitor.findings` so the screen can read Databricks. Full `ai_query` Jobs (below) can replace this seed later when the model path is ready.

The stand-in judge is `PageAnalysisService`. Keep it until the table below agrees with it on the seeded rows. Then `BrandAgentService` can read the table. The return shape stays `verdict` plus one reason per flag.

| Job | Model to ask for | What it must return |
| --- | --- | --- |
| Pick which of the 375 products the page is about | An embedding model. GTE Large (English), or Qwen3-Embedding. | The nearest hub row. This does not decide On brand or Mismatch. |
| Judge the words | A text model such as Claude Sonnet. Haiku is enough if the workspace is limiting cost. | `on-brand`, `review`, or `mismatch`, and one reason per problem. A high flag is a Mismatch. Language-only is a Review. No flags is On brand. |
| Judge the logo, when `logo.image` is set | A vision model. Llama 4 Maverick, or Claude Sonnet. Pass the found image and `assets/alfa-laval-logo.svg`. | Its own flag when the mark does not match the hub logo. Element is a mismatch because the blue field is `#11387F`, 96 away from navy `#0B1128`. The letters match. |

The Gemini image models on that page make pictures. They are the wrong call, and they are not available to `ai_query`.

Sentiment models are on the same page. Leave them off the alert. A page can sound positive and still be off brand.

Write `brand_monitor.findings` with `page_id`, `title`, `verdict`, `flag_count`, `first_reason`, `page_url`, `speaker`, `country`, `detected_at`, `opened_at`, `status`. The score, the queue, and the alert read this table. `status` starts as `new`. `opened_at` stays empty until someone opens the page.

A Lakeflow pipeline or a scheduled Job can run the three calls. Bronze is `pages`. Gold is `findings`.

### 3. Point the screen and the alert at that table

Set `BRAND_CHECK_DATA_SOURCE=databricks` (local `.env` or Vercel env). `/api/scan` then loads `findings` instead of re-judging JSON. Queue clicks call `POST /api/findings/open` to set `opened_at` / `status=opened` (and still write `brand-check-seen` in the browser).

The bell stores people and schedules in this browser under `brand-check-alerts`. It does not send. SQL Alerts / notification destinations wait until after the demo; see the header of `src/Frontend/Features/Alerts/alerts.js`. Do not commit a webhook.

### 4. What can wait for Kim

The public catalogue can load before the real Brand Hub exists. The seeded pages can be judged before a social feed exists. Real email and webhook addresses wait until Kim types them into the bell. Reddit search is the Round Two approved social feed (`collect:reddit`). Do not scrape LinkedIn, Instagram, Facebook, or X until he names another feed.

## Run it

```bash
npm install
npm run collect:reddit   # optional: live Reddit posts → data/reddit-live.json
npm run dev
```

Open http://127.0.0.1:3000. Collect needs no Reddit app keys. If `search.json` is blocked, the script falls back to the Pullpush archive of Reddit posts. If both fail, Scan still runs on `sources.json` alone.

```bash
npm test          # Backend unit + architecture boundary tests
npm run arch      # dependency-cruiser layer rules
npm run build && npm start
```

## Deploy the UI (Databricks Apps)

Do **not** use Vercel. Host the Next.js screen as a **Databricks App** in Diggibyte (`app.yaml` + `npm run start` on `DATABRICKS_APP_PORT`).

Upload source to the **Diggibyte Hackathon team folder**, not a personal `/Users/<you>` home:

`/Hackathon/Teams/team-alfa-laval-kim/brand-check`

(Terraform Job notebooks default to `/Hackathon/Teams/team-alfa-laval-kim/brand-check/jobs` via `workspace_app_path`.)

**Live app URL:** https://brand-check-7474658283989058.aws.databricksapps.com  
(Apps overview: https://diggibyte.databricks.com/apps/brand-check?o=7474658283989058)

**PAT scopes for Apps / Jobs / Genie:** regenerate the token with **`apps`**, **`jobs`**, and **`genie-agents`** in addition to `unity-catalog`, `sql`, and `files` (or use **Other APIs → all-apis**). Without `apps`, `databricks apps create` fails even if workspace import works. Without `jobs`, Terraform cannot create `brand-monitor-reddit`. Without `genie-agents`, `databricks_genie_agent` apply fails and the app cannot call the Conversation API.

1. Seed gold rows once (from a laptop with `DATABRICKS_*` set): `npm run seed:findings`.
2. Import + create/deploy the app into the team folder (`npm run deploy:app`, or the CLI below). In the UI: **Compute → Apps → Create app**, point source at `/Workspace/Hackathon/Teams/team-alfa-laval-kim/brand-check`.
3. On the app, set environment (or secrets) at least:

| Variable | Notes |
| --- | --- |
| `BRAND_CHECK_DATA_SOURCE` | `databricks` (also set in `app.yaml`) |
| `DATABRICKS_CATALOG` | `team_alfa_laval_kim` |
| `DATABRICKS_SCHEMA` | `brand_monitor` |
| `DATABRICKS_WAREHOUSE_ID` | SQL warehouse id (`cd6a84402b391d2d` for Diggibyte) |
| `DATABRICKS_HOST` / `DATABRICKS_TOKEN` / `DATABRICKS_WORKSPACE_ID` | If the app service principal does not already auth SQL; otherwise bind a warehouse resource and use workspace auth |
| `DATABRICKS_GENIE_SPACE_ID` | `terraform output -raw genie_agent_id` after apply; enables live Genie in the panel |

4. Deploy / restart the app. Open the app URL above (or from the Apps overview page).
5. **Share the app** with the team (Overview → Share → add users/groups with `CAN USE`). Team-folder access alone does not grant the app URL; teammates without Share get **403**. Prefer a Diggibyte team group over individuals. Do not leave the source under `/Users/<person>/`.

CLI (Databricks CLI v0.200+ with Apps support), after `databricks auth login --host $DATABRICKS_HOST`:

```bash
npm run deploy:app
# or:
databricks workspace import-dir . /Hackathon/Teams/team-alfa-laval-kim/brand-check --overwrite
databricks apps create brand-check --source-code-path /Workspace/Hackathon/Teams/team-alfa-laval-kim/brand-check
databricks apps deploy brand-check
```

Exact create flags vary by CLI version; the UI Create app flow is fine for the hackathon if it targets the same Hackathon team path. Local demo without Apps: `BRAND_CHECK_DATA_SOURCE=json` and `npm run dev`.

