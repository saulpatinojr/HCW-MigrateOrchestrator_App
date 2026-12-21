# Working plan: public migration project, website integration, and Azure appliance

Status (2026-12-20): Phases 1 to 3 largely done. What is still open there is an owner decision, waits for the next release, or is listed below (approval targeting, Windows commands, one pane sentence). Phase 4 not started; Phase 5 partly done.  
Created: 2026-10-03. Updated: 2026-10-04 (ADR-0027 split; ADR-0028 flip — this repository is the upstream product). Updated: 2026-10-10 (ADR-0030, pane model). Updated: 2026-12-20 (finished boxes ticked after re-checking each one).  
Owner: HybridCloudWorks.  
Update this checklist as work is verified. Move completed-work summaries to `CHANGELOG.md`, record limitations in `VALIDATION.md`, and link open work to GitHub issues once the repository is published.

## Objective and agreed decisions

Publish this project as two public repositories (ADR-0027) that together support an explorer embedded in the existing HybridCloudWorks website and an independently deployable Azure appliance. Treat the first release as a read-only project/reference implementation with documented limitations.

The owner selected:

- Two repositories (2026-10-04, ADR-0027 then ADR-0028): `saulpatinojr/HCW-MigrateOrchestrator_App` is the **upstream product** — the appliance plus the engine, rules, CLI and UI components it is built on, freestanding; `saulpatinojr/HCW-MigrateOrchestrator_AddOn` is the **downstream slim web-front edition** (CSV lab API, site integration), also freestanding, consuming the upstream's published packages. Updates flow downstream when the edition's own tests pass against a new upstream release.
- Reuse the existing Hostinger VPS for the public lab API.
- Start the Azure appliance with authenticated read-only assessment.
- Keep appliance assessments session-only; no durable database initially.
- Target $25–$75 in incremental monthly hosting spend.

The existing website is https://hybridcloudworks.com and its repository is https://github.com/saulpatinojr/HCW-HybridCloudWorks.

## Hosting and ownership

| Component | Home | Source of truth |
| --- | --- | --- |
| Engine packages, rules, CLI, UI components, appliance API/web/worker, `azure-*` packages, appliance Terraform, this plan, the requirement ledger (`REQUIREMENTS.md`) | Public `saulpatinojr/HCW-MigrateOrchestrator_App` (upstream) | `_App` repository |
| Lab API, lab web harness, browser e2e, lab Terraform, Coder template, partner and website-integration docs | Public `saulpatinojr/HCW-MigrateOrchestrator_AddOn` (downstream) | `_Addon` repository |
| Website page `/tools/migration` framing the downstream pane | Existing Azure Static Web Apps website | Website repository |
| Long-form documentation and the shared ADR log (moved from `docs/` on 2026-12-20, owner decision) | HCW documentation site, https://docs.hybridcloudworks.com/apps/migrate-orchestrator/ | Website repository, `docs/apps/migrate-orchestrator/` |
| CSV lab API | Existing Hostinger VPS, behind host-native Caddy | Lab image from `_Addon` (built on the published core); host configuration in website repository |
| Authenticated appliance UI and API | One Azure Container App, same origin | `_App` repository |
| Lab image | Docker Hub `docker.io/hybridcloudworks/img-mo-lab-addon`, by digest | Versioned releases from `_Addon` |
| Appliance image | Docker Hub `docker.io/hybridcloudworks/img-mo-appliance-app`, by digest, through the Docker OIDC connection | Versioned releases from `_App` |
| Reusable core and explorer packages | Public npm registry, `@hybridcloudworks/migration-core` and `@hybridcloudworks/migration-ui` (trusted publishing) | `_App` repository |
| CLI downloads | GitHub Releases | `_App` repository |
| Appliance infrastructure state | Dedicated HCP Terraform workspace | `_App` repository's project Terraform root |
| Existing VPS, wildcard lab DNS, host configuration | Existing HCP Terraform and Ansible configuration | Website repository |

Keep the website separate from both repositories. `_Addon` consumes `_App` only through exact pinned package versions (the two release tarballs of one `_App` tag, pinned by URL and integrity hash, ADR-0030; never `main`). Do not copy the migration codebase into the website, install either repository from `main`, or use a submodule as the release mechanism. `_App` releases first; `_Addon` adopts a release when its `core-update` workflow proves compatibility (ADR-0028).

The website's documented Hostinger setup uses Ansible, Docker, Caddy, and Coder. Follow that model. Do not apply this project's standalone VPS or Cloudflare Tunnel templates to that existing host. Terraform must have one owner for each resource.

## Phase 1 — Prepare the initial public repositories

- [x] **Flip (ADR-0028, 2026-10-04):** `_App` is the upstream product (engine, rules, CLI, UI components, appliance) and publishes the packages; `_Addon` is the downstream web-front edition consuming them. `_Addon` tags `v0.1.0`–`v0.1.3` are historical; `_App` releases start at `v0.2.0`. Downstream flow: `_Addon/.github/workflows/core-update.yml`.
- [x] Decide the repository split and record it: `_App` = appliance, `_Addon` = lab + UI package + shared core (ADR-0027, 2026-10-04).
- [x] Partition the local workspace into the two repositories per the ADR-0027 table (2026-10-04): sibling directories `HCW-AzMigrateOrchestrator_Addon` and `HCW-AzMigrateOrchestrator_App`, each with its own `package.json` workspaces, lockfile, `tsconfig.build.json`, CI, CODEOWNERS, Dependabot, CodeQL, `repository.manifest.json` and packaging scripts. `azure-discovery` was reduced to the interface in `_Addon`; its Azure clients became `packages/azure-arm` in `_App`. `_App` consumes the core through `file:` links to the sibling checkout, which CI pins at `ADDON_REF=v0.1.0` (that tag does not exist yet, so `_App` CI stays red until `_Addon` is pushed and tagged).
- [x] Re-point the edition-boundary test (2026-10-04): `_Addon` forbids any dependency on `@amo/azure-auth`, `@amo/azure-arm`, `@amo/azure-execution` or `@azure/*` and checks the interface package has no Azure endpoint or auth import; `_App` has the mirror `appliance-boundary` test.
- [x] First commits pushed 2026-10-04: `_Addon` `6223f70` on `main`, tagged `v0.1.0`; `_App` `35075cb` on `main`. Grep-based secret scan was clean before the push; gitleaks runs in each repository's `security.yml` on the pushed head — confirm it is green. The `v0.1.0` tag triggered `publish-images.yml` and `release-cli.yml` in `_Addon`; both failed (non-existent `trivy-action@0.29.0`, invalid `release-cli.yml`), so **no image or CLI artifacts exist for `v0.1.0`**. Both workflows are fixed on `main` (`6f9a356`, CI green). `v0.1.1` was cut from `4581e58`; its release workflows ran but failed (Trivy flagged npm's vendored sigstore in the base image after the push; the CLI smoke test globbed intermediates). A `v0.1.1` lab image exists in GHCR that did not pass the scan — do not deploy it. Release workflows were then reordered to scan before pushing (`705c7cd`); `v0.1.2` produced the CLI release (three platforms, checksums, provenance) but the lab image was blocked by the scan gate on a Debian base-image CVE; the runtime stage now applies `apt-get upgrade`, and `v0.1.3` (`df4d820`) published the first scanned lab image: `ghcr.io/saulpatinojr/azure-migration-orchestrator-lab@sha256:e5aa04aa524e35811ebcc565348f80c72207f1a80de81679eb3ddd73b3e24c47`. `_App` pins `ADDON_REF=v0.1.3`; its CI is green.
- [x] Inspect the full candidate Git contents and history for credentials, customer inventories, local output, sensitive configuration, and unrelated files. Most project files were untracked during the initial review; verify the actual staged contents before the first push to either public repository. Verified 2026-12-20: `security.yml` runs gitleaks over the full history (`fetch-depth: 0`) on every push and pull request, and secret scanning and push protection are on (`gh api repos/saulpatinojr/HCW-MigrateOrchestrator_App`, `security_and_analysis`).
- [ ] Confirm the license, ownership metadata, security reporting route, and public project description for each repository. Both are under `saulpatinojr`; transfer to the `HybridCloudWorks` organization was declined by the owner on 2026-12-20: both repositories stay under `saulpatinojr`.
- [ ] Reconcile README, architecture, edition, deployment, and validation documents with current code and the smaller first-release posture.
- [x] Remove obsolete account/image references and distinguish local examples, supported deployment profiles, and experimental templates. Done 2026-10-04: `hcw-architect` → `saulpatinojr` in CODEOWNERS, compose, Coder, Terraform defaults and deployment docs; integration guide points at `@hybridcloudworks/migration-ui` / `_Addon`. Open: Terraform and compose image defaults still end in `:latest` (replace with digests at the Phase 2 release); profile labelling not yet done. Verified 2026-12-20: no image default ends in `:latest` any more (the compose file pins `postgres` by digest; `appliance-azure/variables.tf` requires `image_ref` to be an exact `@sha256:` digest), and `infrastructure/README.md` labels each root with a Status column (supported build, experimental).
- [x] Fix the invalid lab Dockerfile entry in the image-release workflow (2026-10-04). GHCR namespace is `ghcr.io/saulpatinojr/...`, already lowercase; recheck if the owner changes.
- [x] Fix invalid Coder HCL (two single-line blocks used `;`); `terraform fmt -check` and `terraform validate` pass with the coder and docker providers (2026-10-04). Keep Coder integration disabled for the initial deployment; the template is still unvalidated against a live Coder deployment.
- [x] Correct runtime input validation: `applicationGroupTagKey` is no longer rejected by the credential-name filter; `apiKey`/`accountKey`/`accessKey`/`key` still are (tests added, 2026-10-04).
- [ ] Fix approval targeting and execution authorization defects in retained experimental code: use fully scoped collection targets; align UI/API target formats; authenticate mover requests; enforce execution levels in `addResources`; reconcile commit authorization with documentation. Define approval lifetime and reuse explicitly before any future execution release. 2026-12-20: done here, `addResources` now requires the controlled-execution level as well as the enterprise edition (test in `resource-mover.test.ts`), and mover requests are authenticated (Entra token plus an app role, `apps/appliance-api/src/index.ts`). Still open: fully scoped collection targets (approvals are keyed by the collection name alone, so the UI/API target format is not yet aligned either), approval lifetime and reuse; reconciling commit authorization with the documentation was not re-checked.
- [ ] Correct bundle manifest coverage, real type-check commands, Windows command compatibility, and rule-report path normalization. Done 2026-10-04: `scripts/package-repository.ps1` excluded every file (an exclude-array element was parsed as a bare `$` regex); fixed and verified in both repositories. Open: the rest. 2026-12-20: `npm run typecheck` is a real check now (`tsc -b tsconfig.build.json` plus the appliance web, in place of `--dry`, which checked nothing), `npm run clean` uses Node instead of `rm -rf`, and rule paths are stored with forward slashes on every OS (evidence engine and `scripts/bundle-rules-asset.mjs`). Still open: bundle manifest coverage, and `npm run package` is bash only (the PowerShell twin `scripts/package-repository.ps1` exists but no npm script runs it).
- [x] Resolve the root esbuild advisory through a reviewed dependency update; do not use a blanket forced audit fix. Verified 2026-12-20: esbuild is 0.28.2 in `package-lock.json`, `npm audit` reports 0 vulnerabilities, and Dependabot alert 3 (esbuild) was fixed on 2026-10-10.
- [x] Runtime floor decided and applied as one coordinated change (2026-10-04, ADR-0029): Node 26 in `engines`, `@types/node`, every `setup-node`, both container images, the devcontainer and the CLI bundle target — in both repositories. Open: provider and Terraform version review against the website's version-floor policy (Phase 5).
- [x] Add CODEOWNERS, contribution/security guidance, issue and PR templates, Dependabot, CodeQL, secret scanning, and repository rules. Verified 2026-12-20: `.github/CODEOWNERS`, `CONTRIBUTING.md`, `SECURITY.md`, issue forms and the pull request template, `.github/dependabot.yml`, CodeQL in `security.yml`, secret scanning on, and the rulesets `Protect main` (25778324) and `Protect release tags` (25778331) are active.
- [x] Pin Actions to full commit SHAs (2026-10-04, both repositories; versions in trailing comments; Dependabot `github-actions` ecosystem enabled and already proposing bumps). Open: review the Dependabot PRs against the version-floor policy; least-privilege job permissions are set per workflow.
- [x] Require current-head checks and the review → fix → current-head verification cycle in `.github/setup/HANDSHAKE.md` before merge. Verified 2026-12-20: `.github/setup/HANDSHAKE.md` describes the cycle, and the `Protect main` ruleset requires the status checks and dismisses stale reviews on push.
- [x] Enable private vulnerability reporting. Fork PR validation must not receive deployment credentials or execute privileged release jobs. Verified 2026-12-20: private vulnerability reporting is enabled (`gh api .../private-vulnerability-reporting` answers `enabled: true`), and no workflow uses `pull_request_target`.

## Phase 2 — Publish independently consumable artifacts

- [x] Package the core as `@hybridcloudworks/migration-core` and the UI as `@hybridcloudworks/migration-ui` from `_App` (2026-10-04: `scripts/assemble-packages.mjs`, `tests/packaging`, clean-consumer gate). Both names were unpublished on 2026-10-04; scope ownership must be settled by the owner ([the npm publishing page](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/npm-publishing/) step 1).
- [x] Bundle internal workspace implementation and TypeScript declarations; React/React DOM are peers; no `@amo/*` reference survives in the installed packages (asserted by `tests/packaging` and `scripts/verify-packed-consumer.mjs`).
- [x] Preserve browser/prerender-safe imports and document required Tailwind source scanning. Verified 2026-12-20: `packages/ui/src/ui.test.tsx` renders the components with `renderToStaticMarkup`, and the package README written by `scripts/assemble-packages.mjs` and [the npm publishing page](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/npm-publishing/) give the Tailwind `@source` line.
- [x] Test the packed packages in a clean consumer project (`npm run packages:verify`; CI job `packed-consumer`): install from tarballs, run an assessment with rules resolved from inside the package, import the UI, type-check a strict consumer.
- [x] Release tarballs (done 2026-10-11): `release-cli.yml` packs `dist-packages/migration-core` and `migration-ui` on every `v*` tag and attaches both tarballs to the GitHub Release with provenance; the downstream edition pins them by URL + integrity and adopts releases through `core-update`. npm publishing is optional from here on. Verified 2026-12-20: every release since `v0.3.0` carries both tarballs (read from the `v0.3.0` and `v0.4.3` releases).
- [x] Release pipeline hardened (2026-10-25, ADR-0034, ticket AMO-11): `release-cli.yml` is one ordered workflow (check, sea, packages, inventory, attest, release, post-release); only the `release` job can write, it creates the release as a draft and makes it public after checking the ten expected files; CycloneDX SBOMs and provenance are attested and verified against the tag; the tag, `package.json`, `repository.manifest.json` and `package-lock.json` must agree and the commit must be on `main`; a post-release job re-runs `packages:verify` on the released tarballs; `publish-npm.yml` no longer installs `npm@latest`. Static and local evidence when written (2026-10-25). Since then the dry run ([run 40255873485](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/40255873485)), the first real tag (`v0.4.0`, [run 40256029325](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/40256029325)) and `v0.4.1` ([run 40453199382](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/40453199382)) have passed. Ticked on the owner's decision of 2026-12-20. The `Protect release tags` ruleset is active (checked 2026-10-25).
- [ ] Build provenance attached to the release (2026-11-23, ADR-0035, the owner's decision "apps: files"): a release carries an eleventh file, `amo-<version>.intoto.jsonl`, written and checked by `verify-attestations` from the bundles the `attest` job saves, and attached in the same draft. Tests and a rehearsal against the real `v0.4.3` files and attestations are done (`VALIDATION.md`). The next tag has run: `v0.4.4` (2026-12-21) was released with the file, through `attest`, `verify-attestations`, `release` and `post-release`, all green ([release run 50751049972](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/50751049972)). **Open until** a dry run with "attest" ticked has run on GitHub.
- [ ] "Use the sample" button in the upload step (2026-12-17): `MigrationExplorer` and `UploadStep` take an optional `sampleButton` (default off), so the published package behaves as before until a host asks for it. Code, tests and checks are done (`VALIDATION.md`). **Open until** a release carries it and the downstream pane passes `sampleButton` and adds an end-to-end test for the button.
- [ ] Configure npm trusted publishing: `publish-npm.yml` is in place (OIDC, `--provenance`, no token) and gated on `NPM_TRUSTED_PUBLISHING=ready`. **Owner action:** the registry bootstrap in [the npm publishing page](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/npm-publishing/) (create the scope, first publish from a trusted machine, configure the trusted publisher, set the variable). Bootstrap prepared 2026-10-04 (dry runs clean at `v0.2.1`: core 103 files / 76.4 kB, ui 28 files / 14.2 kB) and **paused by the owner** pending the website repository review; resume at step 1 of the runbook. **Deferred** by owner decision 2026-12-20: stays paused, and the packages keep shipping as GitHub Release tarballs (ADR-0030) until the owner reopens it.
- [x] Publish the appliance image to Docker Hub (`publish-images.yml`, moved from GHCR on 2026-10-10 to match the AddOn images; owner steps in [the Docker Hub page](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/docker-hub/)). It publishes on an `_App` tag once `DOCKERHUB_ENABLED` and `DOCKERHUB_CONNECTION` are set. Tags `v0.3.0` and `v0.3.1` were cut after the move and the job was skipped for both (checked in the run history on 2026-10-24), so those two tags have no image. Since then the variables were set and the image is published: `v0.4.0` (2026-10-26, do not deploy), `v0.4.1` (2026-10-27) `v0.4.3` (2026-11-23, `sha256:38221486b9c77b44a42afaf654ad590d9ad062b1137d28f7149870751349886b`), read from Docker Hub on 2026-12-18, and `v0.4.4` (2026-12-21, `sha256:0703769e6cd658a680f9fd25527425115599cf43647b09fe634c8fbea37229e4`, read from the log of [publish-images run 50751050106](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/50751050106)); the README's table lists each digest (ticket #42, closed). The lab image moved to Docker Hub with the AddOn's pane release (`v0.3.0`); its earlier GHCR packages (`v0.1.3`) stay where they are.
- [x] Build, test, and scan release images before promoting a release; SBOM, provenance and digest recorded in the workflow summary (2026-10-04). The gate is proven: `v0.1.2` was blocked on a base-image CVE and nothing was pushed.
- [x] Publish versioned CLI release assets with checksums after platform-specific smoke checks — `v0.1.2` and `v0.1.3` releases carry `amo-linux-x64`, `amo-darwin-arm64`, `amo-windows-x64.exe` and `SHA256SUMS-*.txt`, each smoke-tested (`rules validate` + sample `assess`) and attested.
- [x] Start at `v0.1.0`; pin the website to an exact UI version and deployments to corresponding immutable image digests. Never deploy `latest` or a moving branch as the artifact contract. Verified 2026-12-20: the website frames the AddOn and pins its image by digest (`lab-host/ansible/group_vars/all.yml`, `img-mo-lab-addon` v0.3.8), the AddOn pins the `v0.4.3` tarballs by URL and integrity hash, and the appliance Terraform refuses anything but a digest.
- [x] Pull requests build, lint, scan and start the appliance image (CI job `appliance-image`, ticket #45, 2026-10-24); the job is a required check on `main`.
- [x] Terraform refuses `latest`: `image_ref` in `infrastructure/terraform/appliance-azure` is required and must be an exact `@sha256:` digest (ticket #43). It could not be used for a real deployment until the appliance image was published (ticket #42, closed 2026-10-26; `v0.4.0` and `v0.4.1` have an image).
- [x] `main` and `v*` tags are protected by rulesets applied through `repository-admin.yml` (2026-10-24): `main` takes changes through pull requests with the six required checks, and a `v*` tag cannot be deleted, moved or re-pointed, so the release URLs and integrity hashes the AddOn pins stay valid. (Before this, `v0.3.1` had been moved once: its first `publish-images` run is at the `v0.3.0` commit, its second at the final one.)

## Phase 3: show the explorer on the website as a pane, hosted on the existing lab host (ADR-0030)

- [x] Ship `v0.3.0` with the pane-ready `MigrationExplorer` props, the `AddOnHealth` contract and ADR-0030 (`REFACTOR_APP.md` section 7). Released 2026-10-11; `v0.3.1` followed the same day, and the AddOn pins `v0.3.1` by URL and integrity hash.
- [x] Downstream adoption: the AddOn's `core-update` workflow bumps the release-tarball URLs (it now pins `v0.4.3`) (the sibling checkout and `APP_REF` are retired on its side); its pane app `_Addon/apps/lab-web` mounts `<MigrationExplorer apiBaseUrl="" partners={false} onStageChange={(s) => reportPaneState(s === "running" ? "working" : "ready")} onNavigate={(path) => requestNavigate(path)} contactPath="/contact" />`, owns the Turnstile widget (rendered into the `turnstile` node with the site key from `/api/health`, token passed through `getTurnstileToken`), and posts `hcw-addon` messages (`loading`, `ready`, `working`, `unavailable`) to the origins in `/api/health.siteOrigins`. Verified 2026-12-20: the AddOn's `package.json` pins the `v0.4.3` tarballs, and `apps/lab-web/src/PaneApp.tsx` mounts `MigrationExplorer` with the Turnstile widget from `/api/health`.
- [x] Website route `/tools/migration` renders the generic `AddOnPanePage` for the catalogue row `migration`. The site never installs the UI package; it frames the AddOn. Verified 2026-12-20: the website's `frontend/src/pages/tools/MigrationPage.jsx` renders `<AddOnPanePage addonId="migration" />`.
- [x] Hostname `migration.lab.hybridcloudworks.com` under the existing `*.lab` wildcard DNS and certificate; no DNS or certificate change. Verified 2026-12-20: the website's `group_vars/all.yml` serves the row at `https://migration.{{ lab_host_domain }}` under the existing wildcard.
- [x] Image `docker.io/hybridcloudworks/img-mo-lab-addon` (the name in use; earlier drafts said `hcw-addon-migration`), published by the AddOn's `publish-images.yml` after the scan gate, pinned by digest in the website's `lab-host/ansible/group_vars/all.yml`. Verified 2026-12-20: that file pins `img-mo-lab-addon` `v0.3.8` by digest with an attestation check.
- [x] Hosting by the website's `addons` Ansible role: loopback port 18081, hardened `docker_container` (non-root, read-only, capabilities dropped, memory and pids limits, bounded logs, no socket), Caddy route with the site-only `frame-ancestors`, health wait, rollback by the previous digest. Verified 2026-12-20: the `migration` row in the website's `group_vars/all.yml` has port 18081, memory and pids limits, and the role is described in the website's `lab-host/README.md` (loopback only, read-only root, capabilities dropped, no socket).
- [x] Turnstile on uploads with the site key published by `/api/health`; the exact-origin CORS list may be empty because the pane is same-origin with its API. Verified 2026-12-20: the row sets `AMO_TURNSTILE_SITE_KEY` and an empty `AMO_ALLOWED_ORIGINS`; the pane reads the site key from `/api/health`.
- [x] 5 MB/5,000-row limits, owner-token isolation, 120-minute TTL, bounded memory storage and explicit deletion preserved (unchanged upstream and downstream). Verified 2026-12-20: the limits and the 120-minute TTL are unchanged (`AMO_ASSESSMENT_TTL_MINUTES: "120"` on the host).
- [x] Rate limiting and bounded assessment concurrency: moved downstream to `_Addon/apps/lab-api` (`429 rate_limited`, `503 overloaded`, both with `Retry-After`) and done there; nothing in this repository. Verified 2026-12-20: the AddOn's lab API tests cover `rate_limited` and `overloaded`, and the host sets `AMO_RATE_LIMIT_POSTS` and `AMO_MAX_CONCURRENT`.
- [ ] Telemetry and Coder workspace creation off; upload processing, expiry and restart deletion stated in the pane beside the upload control. 2026-12-20: telemetry (`AMO_TELEMETRY: "0"`) and the workspace provider (`disabled`) are off on the host, and the pane says uploads expire. Still open: restart-deletion wording still missing beside the upload control in the `MigrationExplorer` component.
- [x] Host secrets through the website's vault (`vault_addon_migration_turnstile_secret`); public values in `group_vars`; nothing in Vite bundles, Git, Terraform state or logs. Verified 2026-12-20: the row's `secret_env` reads `TURNSTILE_SECRET` from `vault_addon_migration_turnstile_secret`; public values are in `group_vars`.
- [x] npm publication of `@hybridcloudworks/migration-core` and `@hybridcloudworks/migration-ui` is optional for this phase; the contract is the two release tarballs of one tag, pinned by URL plus integrity hash (ADR-0030). The `file:` link and `APP_REF` are retired. Verified 2026-12-20: the AddOn's `package.json` and `package-lock.json`.

## Phase 4 — Deploy a small read-only Azure appliance

- [ ] Add a project profile in `infrastructure/terraform/appliance-project`, separate from the larger experimental appliance template.
- [ ] Build an appliance image serving the compiled UI and API at the same origin. Protect `/api/*` as appropriate, provide static asset/SPA fallback handling, and avoid introducing a cross-origin UI/API split.
- [ ] Use `migrate.hybridcloudworks.com` for the appliance with verified custom-domain HTTPS. DNS records must have one Terraform owner; coordinate any existing shared-zone configuration rather than duplicating it.
- [ ] Start with one Consumption Container App, minimum/maximum one replica, 0.25 vCPU and 0.5 GiB memory. Confirm these limits through realistic inventory tests before deployment.
- [ ] Provide an explicit reviewed idle-mode change to zero minimum replicas. Explain that restart, revision deployment, or idle shutdown discards session-only assessments.
- [ ] Deploy a user-assigned managed identity with Reader only on approved assessment scopes; enforce that allowlist in the API as well as Azure RBAC.
- [ ] Use tenant-only Entra sign-in with assigned users/groups. Supply API and SPA registration identifiers through separately documented bootstrap; do not give the infrastructure deployment identity broad directory-management permissions.
- [ ] Make execution unavailable in the project profile: reject approvals and Resource Mover write routes, cap user authorization at planning, and expose read-only mode in health responses and UI. Default to disabled execution; Reader RBAC alone is not the application-level control.
- [ ] Add an owner-authorized appliance bundle-download endpoint rebuilding the bundle from the stored assessment.
- [ ] Omit PostgreSQL, the polling worker, custom VNet, private endpoints, and Application Insights initially. Use bounded, content-free platform logs and explicitly disclose temporary storage.
- [ ] Run real test-scope sign-in and Resource Graph assessments before describing authenticated discovery as validated. Do not enable migration execution as part of these tests.

## Phase 5 — Terraform and delivery controls

- [ ] Follow the website's IaC standard, tagging contract, naming guidance, required-input inventory, and secrets-placement rules. Preserve existing resource addresses and ownership.
- [ ] Create HCP workspace `hcw-amo-project` in organization `hcw`, under a new `Projects` project. Verify availability before creation. Never point this root at `hcw-azure`, `hcw-lab`, or legacy `HCW` state.
- [ ] Configure HCP dynamic Azure credentials with separate plan/apply permissions and trust scoped to the exact project, workspace, and run phase.
- [ ] Keep automatic apply disabled. Delivery is an explicit protected manual action; review the current plan before approval and reject unexpected destroys/replacements.
- [x] Pin verified provider versions; commit `.terraform.lock.hcl` for each supported deployable root and relevant platform checksums. Verified 2026-12-20: the one deployable root, `appliance-azure`, commits `.terraform.lock.hcl` with platform hashes, and `tests/security/terraform-lock-hashes.test.mjs` checks them.
- [ ] Run credential-free Terraform formatting, initialization without a backend, validation, TFLint, policy/security checks, and project-profile tests in PR CI. Run authenticated plans only through the approved HCP workflow. 2026-12-20: still open, TFLint not yet in iac-validate.yml.
- [x] Keep Terraform state, saved plans, real variable files, `.env`, credentials, and customer inventory out of Git and public artifacts. Add missing `*.tfplan` exclusions. Verified 2026-12-20: `.gitignore` excludes `*.tfstate`, `*.tfplan`, `*.plan` (the saved plan [the appliance deployment guide](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/appliance-deployment/) makes, added this day), `*.tfvars`, `.env` and `.terraform/`, and both repository ZIP scripts (`scripts/package-repository.sh` and `.ps1`) now leave out `*.tfplan`, `*.plan` and `*.tfvars` too and fail if one gets in.
- [x] Do not generate secret values through Terraform. Provision required secrets out-of-band and record references and consumers, never values. Verified 2026-12-20: no `random_password`, `tls_private_key` or application password resource in `infrastructure/terraform`.
- [ ] Set a $50 monthly incremental budget target and alerts at 50%, 80%, and 100%; budget alerts are notifications, not a hard spending cap. Check the regional estimate before apply and review actual cost after two weeks.

## Acceptance gates and rollout order

| Gate | Required evidence |
| --- | --- |
| Public source upload | Reviewed candidate Git contents/history; accurate project posture; no secrets or customer data; coherent release workflows |
| Core verification | `npm test`, `npm run rules:validate`, golden comparison, real frontend type checks and builds |
| Artifact release | Clean packed-package installation; both Docker images build and pass smoke/security checks; documented version, digest, SBOM, provenance |
| Infrastructure | Supported Terraform roots initialize/validate; reviewed HCP plan; no unexpected destruction or duplicated ownership |
| Website | Prerender and route checks; browser upload, Turnstile, CORS, assessment, file/ZIP download, isolation, deletion and TTL tests |
| Hostinger | Additive Ansible change; loopback API binding; healthy Caddy routing; unrelated host services unaffected; digest rollback verified |
| Appliance | Assigned-user sign-in; allowed-scope discovery; denied unapproved scopes; owner-only bundles; execution refused; documented session loss after restart |
| Public uploads | Migration-rule sources independently verified; deployed browser checks green; limits and privacy disclosures present |
| Operating budget | Regional estimate fits the agreed target; alert delivery configured; actual cost reviewed after two weeks |

Rollout sequence:

1. Prepare and publish reviewed public source without automatically deploying it.
2. Publish verified UI, container, and CLI release artifacts.
3. Integrate the exact UI release into the website and deploy the lab API through existing host management.
4. Enable public uploads only after deployed validation passes.
5. Deploy and validate the read-only Azure appliance independently.

A code publication is not a deployment approval. Keep external publishing, infrastructure application, and website delivery explicit and reviewable.

## Initial review baseline and limitations

The review executed on 2026-10-03 reported:

- 92 passing tests and a passing core TypeScript build.
- 35 rules, snapshot `1.0.35`, with matching corpus checksum.
- A 29-resource sample assessment producing 51 files and no safety findings.
- Passing appliance-web type check and appliance-web/UI-harness builds.
- Passing formatting checks for the Azure, Cloudflare, and Hostinger Terraform directories, but a Coder template parse failure.
- One moderate root esbuild advisory.

These are historical review observations, not evidence for a future release head. Checks used Node 26.7 while existing CI targeted Node 22. Live Azure, PostgreSQL, Coder, Docker deployment, provider initialization/validation, and browser E2E were not established by that review. Structural rule validation does not establish correctness of Azure support statements.

## Assumptions and deferred work

- The existing VPS has capacity; measure it before adding the service.
- The proposed repository/package/domain/workspace names need ownership and collision verification, not automatic substitution with unrelated names.
- The $25–$75 range is an incremental budget target, not a provider quote or guarantee. Logging, compute, HCP entitlements, and provider plans must be checked before deployment.
- No new Hostinger purchase, Cloudflare Tunnel, PostgreSQL, polling worker, Coder infrastructure, live migration execution, Marketplace listing, or production-readiness claim is included in the initial release.
- Durable storage, additional replicas, execution, and customer-facing enterprise operation require separate design decisions, security review, and live validation.

## Reference sources

- Website: https://github.com/saulpatinojr/HCW-HybridCloudWorks
- Existing host management: https://github.com/saulpatinojr/HCW-HybridCloudWorks/blob/main/lab-host/README.md
- Existing VPS ownership: https://github.com/saulpatinojr/HCW-HybridCloudWorks/blob/main/infra-lab/README.md
- HCW IaC standard: https://github.com/saulpatinojr/HCW-HybridCloudWorks/blob/main/docs/standards/iac-repository-standard.md
- npm trusted publishing: https://docs.npmjs.com/trusted-publishers/
- Public npm packages: https://docs.npmjs.com/about-public-packages/
- GHCR: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry
- GitHub Actions security: https://docs.github.com/en/actions/reference/security/secure-use
- HCP dynamic credentials: https://developer.hashicorp.com/terraform/cloud-docs/dynamic-provider-credentials
- Terraform lock files: https://developer.hashicorp.com/terraform/language/files/dependency-lock
- Container Apps plans: https://learn.microsoft.com/en-us/azure/container-apps/plans
- Container Apps billing: https://learn.microsoft.com/en-us/azure/container-apps/billing

Sources and website configuration were inspected on 2026-10-03. Recheck provider contracts and runtime versions when implementing.
