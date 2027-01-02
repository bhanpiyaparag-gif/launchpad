# Launchpad

[Open Launchpad](https://bhanpiyaparag-gif.github.io/launchpad/)

Discover student opportunities, import a résumé and take an application from a shortlist to a reviewed draft. Applications and emails are never submitted automatically.

## Owner checklist

1. Open [Launchpad](https://bhanpiyaparag-gif.github.io/launchpad/) in a private window. Skip the questions, open a listing and save it. Reload and check Saved. Choose **Add all saved deadlines (.ics)** to download one file for your calendar. Import it again after dates change. Only selected future alarms are included.
2. Every four days, open **View updates** and check the date and any source warnings. Compare a few deadlines against the organiser’s page. If a listing is wrong, use **Report a problem or request removal** in its details. For removal requests, check the public listing and remove the affected contact or listing from its source before refreshing.
3. Open [Actions](https://github.com/bhanpiyaparag-gif/launchpad/actions). Look for green checks on **Refresh Launchpad** and **Publish Launchpad**. If a refresh is late, select it and choose **Run workflow** on **main**. If a run failed, click the red step and use **Re-run failed jobs** once. For repeated failures, give the maintainer the run link and the source name. Never share student files, private calendar URLs or sign-in codes.
4. If the website breaks after a change, first try a private window. Do not clear browser data as that removes local work. If the problem persists, ask the maintainer to revert the change and rerun **Publish Launchpad**. Check the live link again when it turns green.
5. If cloud reminders stop, check **Check Launchpad deadlines** separately. Until service resumes, use the calendar download and check alarms in your calendar app.

## Try it

1. Upload a text PDF, DOCX or TXT file up to 5 MB, or paste text. Review the detected fields. PDF extraction reads up to 16 pages. Scans and Pages files need converting first. The published app loads its PDF tools and fonts on demand. Document processing stays in the browser.
2. Enable profile ranking and choose interests. Filter the directory, check the official listing and save a role.
3. Start an application. Use Essay, Resume, Cover letter or a published contact’s email editor. Expand **Write with AI**, review the download size, agree if you want to use it, set a prompt and word limit and generate a preview. Check all facts and the organiser’s rules. Generated previews fit the word limit. Choose **Show full draft** to inspect any omitted text. **Use this draft** copies your edits to the editor even if you go over the limit. Templates work without model downloads.
4. Export PDFs and copy answers into the organiser’s form. Check eligibility and dates independently. Submit yourself.
5. In Applications, select × and confirm to hide an application. Your checklist, drafts, notes, bookmark and reminders stay intact. Choose Start application again to restore progress. This does not withdraw any external submission.

### AI and privacy

The public GitHub Pages homepage loads Google Analytics for visits without query strings or fragments. The loader skips local files, previews, cloud connection links, browsers with Global Privacy Control or Do Not Track enabled, and other hosted copies. Tests block external reporting.

The model runs locally in a dedicated web worker. Qwen2.5 0.5B Instruct (Apache 2.0) downloads from [Hugging Face](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct) with an ONNX runtime from jsDelivr. Allow roughly 820 MB plus several GB of free memory. Browser caching is best effort. Use a desktop for generation. No AI key or payment is required. The model may invent facts. Phrase highlighting is a heuristic. Inputs are not sent to a generation API. Asset servers receive normal network metadata.

The app stores unencrypted drafts and profiles in your browser. Use a personal device. Raw résumé files stay on the device. Connecting cloud sync shares the profile and text you saved, including notes, drafts, interests, applications and reminder settings.

## Connect from GitHub Pages

1. Open **Cloud & alerts → Connect cloud**. Sign in with ChatGPT on the Launchpad service and select **Connect this device**. You return to GitHub Pages automatically. Each link lasts 30 days.
2. If both sides have work, review the choice before replacing a copy. Auto-sync sends local edits after a short delay. Keep the tab open until it says **Synced**. Other open devices check about once a minute. Conflicting edits pause sync until you choose a copy.
3. Choose **Enable & test notifications** and allow notifications on each device. On iPhone, open Launchpad from the Home Screen. A successful push test means the provider accepted it. Check the device for receipt.
4. Open an opportunity and choose a reminder lead time. Under **Cloud & alerts**, subscribe once using your calendar app or copy the private URL into a calendar’s subscription settings. Anyone with this URL can read the events. Calendar refresh intervals and alarm support vary.
5. **Disconnect device** stops sync and push for that browser. **Manage linked devices and cloud data** lets you revoke GitHub devices or delete the cloud copy, alerts and calendar link. Clear local data separately.

## Deadline reminders

The service checks deadlines hourly, independent of the four-day opportunity refresh. For dates without a published time, alarms fire at midnight UTC on the selected reminder day. Connected devices share the service directory, account, calendar and notification inbox. Signed-out visitors get foreground reminders while the app is open and can export individual calendar alarms.

Schedule a separate hourly GET to /api/reminders and repeat while more is true. Compare checkedAt with GET /api/reminders/status. These endpoints return only clock status. The worker reads the stored directory without calling listing providers. It catches up overdue reminders before expiry. It evaluates explicit offsets as instants and date-only lead days at midnight UTC. Each account has its own delivery log. A known deadline extension rearms the alert. Cancellations and expiry stop outstanding retries. A provider failure does not block the in-app entry. Retryable deliveries are attempted on subsequent passes.

A deadline change can only take effect once it is in the saved feed. Background tasks may be delayed. Use the official listing for final confirmation. Calendar update frequency depends on the subscriber.

## GitHub release

Use a new repository with main as default branch. Upload the extracted source, including .github and .gitignore. Never upload personal documents or the Mac installer directory. In Settings → Pages choose GitHub Actions. Enable Actions, allow the refresh workflow to commit to main, and run Publish Launchpad. The scheduled four-day Python refresh updates the directory and triggers a Pages build. Confirm the workflow passes. External sources can time out or block requests. 200 active links is a replenishment target, never a guarantee.

GitHub Pages serves the local-first version including the AI writer. The live GitHub origin and return path are fixed in api.js and studio.tsx. Forks must configure their own backend and exact approved origin. Only host trusted code on the same github.io origin, since other projects there share browser storage. To run locally, install Node 24, pnpm 11.25, Python 3 and Chrome. Run these commands.

    pnpm install --frozen-lockfile --ignore-scripts
    pnpm build
    pnpm test
    python3 -m http.server 8100 --directory public

Open http://localhost:8100/. Use HTTPS for remote deployments. For a separate optional real-model test, set MODEL_DIR to a local copy of the pinned Hugging Face revision in ai.js including tokenizer files and onnx/model_q4.onnx. Run node verify-model.mjs with that environment variable. Only a fictional student is used.

## Hosted server

The hosted edition uses a Sites Worker with a private R2 binding BUCKET. Build with node build.mjs and deploy dist/server/index.js through Sites. Register your own project and create .openai/hosting.json with its project_id, r2 set to BUCKET and d1 set to null. Update the hosted link in studio.tsx. Do not serve this worker on a plain origin. It relies on the Sites gateway to strip untrusted identity headers and provide authenticated user IDs. The public feed and account APIs have separate routes. An idempotent GET /api/check checks for updates when due. Schedule it every four days. Feed loads also request a due refresh. No endpoint accepts visitor-supplied opportunity updates.

One push subscription per account. Enabling push sends a test to the registering device. Notification permission and a compatible browser are required. Email digests are optional and hidden until the operator configures RESEND_API_KEY and MAIL_FROM for a verified sender. Use hosted secrets only. Check delivery and provider limits before scaling. Scheduled polling, browser push and calendar clients are not suitable for exact-time guarantees.

The original directory uses HTML and JavaScript. The AI editor and cloud controls are React/TypeScript components bundled by esbuild. Tests exercise the UI at seven widths, document exports, directory replenishment, contact extraction, mocked account isolation, subscription revocation and reminders. External form filling requires manual copying because websites isolate unrelated origins.

## Credits

See dmsans.txt and dmserifdisplay.txt for the font licences. PDF.js is embedded with its Apache 2.0 notice. React, Transformers.js and other dependencies retain their upstream licenses. Listing content and links belong to their organisers.
