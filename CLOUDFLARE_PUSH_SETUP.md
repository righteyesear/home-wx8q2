# Cloudflare Push Worker deployment checklist

`cloudflare-push-worker.js` is deployed manually. A code upload alone is not
enough; the bindings, secrets, and Cron Trigger below must also exist.

## Required configuration

1. Deploy `cloudflare-push-worker.js` to
   `push-notifications.miurayukimail.workers.dev`.
2. Bind a Workers KV namespace with the variable name `KV`.
3. Configure these Worker secrets:
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `ADMIN_TOKEN` (a long random value used only for diagnostic endpoints)
   - `GITHUB_TOKEN` *(optional but recommended for punctual AI/report scheduling — Fine-grained PAT scoped only to `righteyesear/home-wx8q2` with `Actions: Read and write` permission)*
4. Ensure `VAPID_PUBLIC_KEY` exactly matches the public key in
   `js/notifications.js`.
5. Add the Yahoo weather proxy as a Service Binding named `YAHOO_PROXY`.
   Direct fetch is used as a fallback, but the binding is recommended.
6. Configure a Cron Trigger (`* * * * *` for 1-minute resolution, or `*/5 * * * *` for 5-minute resolution):

   ```text
   * * * * *
   ```
   *(Note: Heartbeat writes to KV `cron_last_run` are throttled to once per hour (`minute === 0`) and JMA/Rain/Subscription states are only written when changed, keeping daily KV write/delete operations around ~100–250/day — well below the Cloudflare Workers Free tier limit of 1,000 writes/day.)*

7. `ALLOWED_ORIGINS` is optional. When omitted, subscription writes are
   accepted from `https://righteyesear.github.io` and local development only.
   If the dashboard origin changes, set this Worker variable to a comma-separated
   allowlist such as `https://example.github.io,https://weather.example.com`.

## What to upload to Cloudflare

Upload only `cloudflare-push-worker.js` as the Worker code. The following files
must be published with the GitHub Pages dashboard instead and are not pasted into
Cloudflare:

- `sw.js`
- `js/notifications.js`
- `scripts/ai_advisor.py`

The existing `KV`, `YAHOO_PROXY`, VAPID secrets, admin secret, and `* * * * *`
Cron Trigger remain required. No new mandatory binding or secret was added.

Urgent rain and warning pushes now use short delivery TTLs and high urgency, while
calendar and summary messages use longer TTLs and low urgency. A category-specific
Web Push topic replaces only stale messages in the same category instead of
replacing unrelated alerts.

## Verification

Open the public status endpoint:

```text
https://push-notifications.miurayukimail.workers.dev/api/status
```

Confirm:

- `subscribers` is at least 1;
- `cron.lastRun` exists and `cron.ageMinutes` is a small number;
- both VAPID key flags are `true`;
- `lastDelivery.failed` is 0 after a test.

Diagnostic notification endpoints require the admin token:

```powershell
$headers = @{ Authorization = "Bearer <ADMIN_TOKEN>" }
Invoke-RestMethod `
  -Uri "https://push-notifications.miurayukimail.workers.dev/api/test" `
  -Method Post `
  -Headers $headers
```

The expected result has `sent` greater than 0 and `failed` equal to 0.

## Subscription recovery

The dashboard now re-sends an existing browser subscription to the Worker
whenever the page loads. This restores KV registrations lost during a Worker
or namespace replacement. If the footer shows `通知再登録が必要`, press the
notification button once after checking the Worker configuration.

## GitHub Actions punctual scheduler (`GITHUB_TOKEN`)

When `GITHUB_TOKEN` is configured as a Worker secret, the existing `* * * * *`
Cron Trigger also dispatches GitHub Actions workflows on schedule via
`workflow_dispatch` (bypassing GitHub's congested `schedule` queue):

| Job ID | Workflow | Schedule (JST) | Notes |
| --- | --- | --- | --- |
| `ai_update` | `ai_update.yml` | `04:03`, `07:03`–`22:03` (17/day) | Stays safely below 20 RPD quota |
| `report_weekly_draft` | `report_update.yml` (`weekly-draft`) | Every 3h at `:17` | No Gemini call |
| `report_weekly_ai` | `report_update.yml` (`weekly`) | Mon `06:12` | Avoids `:00` congestion |
| `report_monthly_ai` | `report_update.yml` (`monthly`) | 1st of month `09:12` | Avoids `:00` congestion |

* **Zero duplicate runs:** Each dispatch slot is deduplicated in `KV`, and the
  GitHub Actions `schedule` triggers automatically skip if already updated
  (serving only as a fallback safety net if `GITHUB_TOKEN` expires or is unset).
* **CPU / KV budget:** Runs on `:03`, `:12`, `:17` (offset from `:00/:05/:15`
  push checks), uses `< 1 ms` CPU, and adds only ~25–50 KV writes/day.
* **Manual dispatch verification:**

```powershell
$headers = @{ Authorization = "Bearer <ADMIN_TOKEN>" }
Invoke-RestMethod `
  -Uri "https://push-notifications.miurayukimail.workers.dev/api/test/dispatch?job=ai_update" `
  -Method Post `
  -Headers $headers
```

Then verify `githubScheduler.enabled === true` and `githubScheduler.lastDispatch.ok === true`
at `https://push-notifications.miurayukimail.workers.dev/api/status`.
