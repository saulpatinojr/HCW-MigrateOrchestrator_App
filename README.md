<p align="center">
  <img src=".github/assets/banner.svg" alt="MigrateOrchestrator banner in the app's own pink: the Hybrid Cloud Works logo and name, the product name and the words 'For every Azure resource: how it moves, what to check first, and the evidence behind the answer', beside resources moving from a source estate to a destination, with one left for validation. It has a light and a dark version." width="100%">
</p>

<p align="center">
  <a href="https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/ci.yml"><img src="https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/ci.yml/badge.svg" alt="ci workflow status"></a>
  <a href="https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/security.yml"><img src="https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/security.yml/badge.svg" alt="security workflow status"></a>
  <a href="https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases"><img src="https://img.shields.io/github/v/release/saulpatinojr/HCW-MigrateOrchestrator_App?label=release&color=8C3458" alt="latest release"></a>
  <a href="https://docs.hybridcloudworks.com/apps/migrate-orchestrator/decisions/0029-node-26-runtime-floor/"><img src="https://img.shields.io/badge/node-%3E%3D26-339933?logo=node.js&logoColor=white" alt="Node 26 or newer"></a>
  <a href="https://hub.docker.com/r/hybridcloudworks/img-mo-appliance-app"><img src="https://img.shields.io/badge/docker.io-hybridcloudworks%2Fimg--mo--appliance--app-2496ED?logo=docker&logoColor=white" alt="appliance image on Docker Hub"></a>
  <a href="https://www.bestpractices.dev/projects/17019"><img src="https://www.bestpractices.dev/projects/17019/badge" alt="OpenSSF Best Practices"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/saulpatinojr/HCW-MigrateOrchestrator_App" alt="MIT license"></a>
</p>

I plan Azure migrations for a living, and for years every plan started the same way: an inventory exported from the
portal, a spreadsheet, and a day of reading Microsoft Learn move-support pages one resource type at a time. I built
MigrateOrchestrator to do that reading for me, keep the sources next to every answer, and say plainly when an export
alone is not enough to know.

Give it an inventory of an Azure estate and it answers, resource by resource, **how it moves**: a native move, an
orchestrated migration, recreate and migrate the data, recreate only, or retain, retire, replace, redesign. Each answer
carries the evidence and the rule versions behind it, what information is missing, a confidence band, prerequisites,
risks, validation and rollback steps, and generated Terraform, PowerShell, Azure CLI scaffolding and runbooks. When the
evidence is not there, the answer is `unknown-requires-validation`, never a guess.

> [!TIP]
> **Try it without installing anything.** The lab edition at
> [hybridcloudworks.com/tools/migration](https://hybridcloudworks.com/tools/migration) takes the CSV the Azure portal
> exports and shows the plan. It runs this engine, cannot reach Azure, and keeps nothing after two hours. Its
> documentation is the [lab edition page](https://docs.hybridcloudworks.com/addons/migrate-orchestrator/).

> [!IMPORTANT]
> **Status: reference implementation, not production.** Sign-in, Resource Graph and Resource Mover are implemented
> against the REST APIs and tested with fakes; none has run against a live tenant. Every limitation is recorded in
> [`VALIDATION.md`](VALIDATION.md).

## What is in this repository

| Piece | What it does | Where |
|---|---|---|
| **Migration intelligence core** | Taxonomy, hardened `resources.csv` parser, evidence engine, classification with confidence and reason codes, dependency mapping, wave planning, report and infrastructure generators | `packages/*` |
| **Rule corpus** | 35 versioned, checksummed rules: 34 Azure resource types across 14 provider files, plus one organisation standard. Each Azure rule cites its Microsoft Learn sources with a retrieval date and has a review date | [`rules/`](rules) |
| **19 bounded agents** | Intake, discovery, dependencies, evidence, classification, landing zone, IaC, data, DR, waves, validation, security, report and others, run in order by one orchestrator. The **Safety Agent** always runs last, and the **Human Approval Gate** denies by default | `packages/agents` |
| **`amo` CLI** | `amo assess` over a CSV, and `amo rules validate \| report \| snapshot \| coverage` | `apps/cli` |
| **Explorer UI components** | The React upload, questionnaire, progress, decision table, wave plan and generated-files views | `packages/ui` |
| **Azure appliance** | Signed-in, read-only-by-default assessment of a real estate, with approval-gated planning and execution | `apps/appliance-*`, `apps/worker`, [`infrastructure/`](infrastructure/README.md) |

## How an assessment runs

```mermaid
flowchart LR
  IN["Inventory<br/>CSV export, or Resource Graph<br/>(appliance, signed in)"] --> ING["Ingest and normalise<br/>reject unsafe input"]
  ING --> DEP["Map dependencies"]
  RULES[("Rule corpus<br/>Microsoft Learn sources")] --> CLS
  DEP --> CLS["Classify each resource<br/>disposition · confidence · risks"]
  CLS --> PLAN["Landing zone · waves<br/>validation · DR · security"]
  PLAN --> GEN["Generate<br/>reports · Terraform · scripts · runbooks"]
  GEN --> SAFE{"Safety Agent<br/>runs last"}
  SAFE -->|"no critical finding"| OUT["Output bundle<br/>labelled and hashed"]
  SAFE -->|"critical finding"| FAIL["Assessment fails"]
```

Deterministic rules decide; language models never do. Infrastructure, configuration, identity and data are decided as
separate dimensions, because a resource that moves with ARM can still need its data migrated and its identity rebuilt.
Azure Site Recovery is never offered as a default migration path: migration and disaster recovery are kept apart.

### The confidence cap for inventory-only runs

A portal export says what exists, not how it is configured. So a conclusion drawn from a CSV alone (an unauthenticated
run) is capped at a confidence of **0.74**, one step below the **0.75** where the "high" band starts. The rationale
records the cap on each decision, and only the signed-in appliance, reading the estate itself, can reach "high".

## The appliance: signed in, read-only by default

The appliance reads a client's own Azure scope through Resource Graph and gates every change behind roles and approvals.

- **Every call needs a Microsoft Entra token with an app role.** The API checks the RS256 signature against the
  tenant's published keys, then the issuer, audience, tenant, expiry and not-before, with no external JWT library. A
  valid token with no `Migration.*` role, or an unknown one, gets a 403. Only the health and agent-list routes are open.
- **Roles map to execution levels**, and higher levels include lower ones:

  | App role | Level it grants | What that allows |
  |---|---|---|
  | `Migration.Read` | discovery | Assess only |
  | `Migration.Plan` | planning | Plans and generated artifacts |
  | `Migration.Execute` | controlled execution | Gated Resource Mover operations, with a recorded approval |
  | `Migration.Execute.Destructive` | destructive execution | Source deletion and irreversible operations, with a recorded approval |

- **Approvals follow a two-person rule.** An approval you recorded yourself does not count for your own move or
  cutover. A lab or single-operator appliance can switch that off with `AMO_ALLOW_SELF_APPROVAL=true`; it is off by
  default and the Terraform here never sets it.
- **No client secrets.** Identity is a managed identity, workload identity federation or the signed-in CLI. Any
  `AMO_*` or `AZURE_*` variable ending in `CLIENT_SECRET` or `PASSWORD`, `AZURE_CLIENT_CERTIFICATE_PATH` or
  `AZURE_USERNAME` stops the appliance at startup.

The appliance runs on Azure Container Apps with a user-assigned managed identity and a private PostgreSQL Flexible
Server; the Terraform is in [`infrastructure/terraform/appliance-azure`](infrastructure/terraform/appliance-azure) and the
steps are in the [appliance deployment guide](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/appliance-deployment/).
It has been applied to one sandbox subscription, never to production, and no signed-in call has been tested yet.

## Two editions, one engine

```mermaid
flowchart LR
  subgraph App["HCW-MigrateOrchestrator_App (this repository)"]
    CORE["Engine and rules"]
    UI["Explorer UI components"]
    AZ["Azure clients<br/>never published"]
    APP["Appliance"]
    CORE --> APP
    UI --> APP
    AZ --> APP
  end
  subgraph Lab["HCW-MigrateOrchestrator_AddOn (lab edition)"]
    LAB["CSV lab API and pane"]
  end
  CORE -- "@hybridcloudworks/migration-core" --> LAB
  UI -- "@hybridcloudworks/migration-ui" --> LAB
  LAB --> SITE["hybridcloudworks.com/tools/migration"]
```

Each `v*` release attaches two packages to its GitHub Release, **`@hybridcloudworks/migration-core`** and
**`@hybridcloudworks/migration-ui`**, built by [`scripts/assemble-packages.mjs`](scripts/assemble-packages.mjs). The
[lab edition](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_AddOn) pins both by URL and integrity hash and
adopts each new release through a pull request that runs its own tests first. The Azure clients (`azure-auth`,
`azure-arm`, `azure-execution`) are never published, so the lab edition has no code that could reach Azure;
[`tests/security/appliance-boundary.test.mjs`](tests/security/appliance-boundary.test.mjs) and
[`tests/packaging/`](tests/packaging) hold that line.

## Quick start

You need Node 26 or newer (`node --version` should print `v26` or higher), or the devcontainer. The repository's
`.npmrc` sets `engine-strict=true`, so `npm ci` on an older Node stops with an "Unsupported engine" error.

```bash
npm ci && npm test            # build, assemble both packages, run the tests
npm run rules:validate        # 35 rules; snapshot and checksum
npm run assess:sample         # assess the synthetic sample into .local/assessment-output
npm run packages:verify       # pack both packages and use them from an empty project
```

The same in PowerShell:

```powershell
npm ci; npm test; npm run rules:validate; npm run assess:sample
```

The sample, [`samples/resources-csv/sample-resources.csv`](samples/resources-csv/sample-resources.csv), is fictional:
subscription `00000000-0000-0000-0000-000000000001` and `hcw-sample-*` names only. To assess your own export and get a
zip of the bundle:

```bash
node apps/cli/dist/main.js assess --csv inventory.csv --out ./out --region westus3 --zip
```

No Node at run time? Each release also attaches `amo-linux-x64`, `amo-darwin-arm64` and `amo-windows-x64.exe` with
their `SHA256SUMS-*.txt` on the [latest release](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases/latest).

<details>
<summary><strong>Run the appliance locally</strong></summary>

```bash
npm run web:build                                       # appliance web UI (Vite, React, MSAL)
docker compose -f docker-compose.appliance.yml up --build
```

</details>

<details>
<summary><strong>Releases and artifacts</strong></summary>

A `vX.Y.Z` tag (three numbers, such as `v0.5.1`) publishes the CLI binaries and the two packages, only after the
checks pass. The GitHub Release is created as a draft and made public only after its files and their attestations are
checked. Any other tag (`vtest`, `v1.2.3-rc.1`) starts nothing.

| Artifact | Where | Gate |
|---|---|---|
| CLI binaries | GitHub Releases, three platforms, with `SHA256SUMS-*.txt`, signed build provenance (`amo-<version>.intoto.jsonl`) and a signed CycloneDX SBOM | Each binary smoke-tested (`rules validate` and a sample `assess`) |
| `@hybridcloudworks/migration-core`, `@hybridcloudworks/migration-ui` | GitHub Release assets (`hybridcloudworks-migration-{core,ui}-<version>.tgz`) with signed provenance and SBOM | Clean-consumer gate (`npm run packages:verify`) before and after release |
| Appliance image | `docker.io/hybridcloudworks/img-mo-appliance-app`, scanned, with provenance and SBOM | Only for a tag pushed while the repository variable `DOCKERHUB_ENABLED` is `true`. Deploy by digest; Terraform refuses anything else |

Tags with an appliance image, read from Docker Hub (the last row on 2026-12-30, the others on 2026-12-18 and 2026-12-21):

| Tag | Appliance image |
|---|---|
| `v0.2.0`, `v0.2.1` | None (pushed to GitHub Container Registry before the move to Docker Hub) |
| `v0.3.0`, `v0.3.1` | None (`publish-images` skipped; the variable was not set) |
| `v0.4.0` | `sha256:b93797b971a013cef83e8f7db5a0f8aa6f3fadbec2805c26674ca280b20a2cea`. Do not deploy it to Azure: it cannot start against an Azure database (fixed in `v0.4.1`) |
| `v0.4.1` | `sha256:38a8b58436fe75d195119b3e085e0251c8891df42ba80a4a7dddff769668098d` |
| `v0.4.3` | `sha256:38221486b9c77b44a42afaf654ad590d9ad062b1137d28f7149870751349886b`. `v0.4.2` has none: the release check refused its commit |
| `v0.4.4` | `sha256:0703769e6cd658a680f9fd25527425115599cf43647b09fe634c8fbea37229e4` |
| `v0.5.0` | `sha256:a124be31f692a46f8855457fdfe9cba6e8769c32ac2d2c3e29737d0d40bc3d56` |

To check a tag, open the [publish-images runs](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/publish-images.yml),
confirm the run for it says "success", and verify the digest the run printed (bash or PowerShell):

```bash
gh attestation verify oci://docker.io/hybridcloudworks/img-mo-appliance-app@sha256:38221486b9c77b44a42afaf654ad590d9ad062b1137d28f7149870751349886b --repo saulpatinojr/HCW-MigrateOrchestrator_App
```

**If a release stops half-way, or someone presses Re-run jobs.** A published version never changes: deployments use
the image by its digest (the fingerprint of the image), and the lab edition pins the two package files by their hash.
**Re-run jobs** on an old run keeps the tag, so each workflow has to notice by itself that its part of the version is
already out:

- [`publish-images.yml`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/blob/main/.github/workflows/publish-images.yml) asks Docker Hub whether the image tag
  `vX.Y.Z` already exists, in a step named "This version is not already published"
  ([`scripts/refuse-published-tag.sh`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/blob/main/scripts/refuse-published-tag.sh)), before it logs in or builds
  anything. If the answer is yes, the step is red and says "this version is already published; nothing was changed". If
  it cannot get an answer (Docker Hub did not reply, or replied with an error), the step is also red and says "could not
  tell": it never guesses. The image is pushed without a tag first, then scanned and attested (given its signed build
  record), and gets its `vX.Y.Z` tag last, so a run that stops earlier leaves no version tag.
- [`release-cli.yml`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/blob/main/.github/workflows/release-cli.yml) has had its own rule since the release pipeline
  was rebuilt: a release that already exists for the tag, draft or public, is never touched and no file is replaced.
  The check is in its last writing job, so a re-run of the whole workflow builds and attests everything again and then
  stops at the `release` job, saying the tag "already has a public release". Nothing public changes, but the re-run
  is wasted work and leaves a second set of signing-log entries, so do not press it on a release that finished.
- [`publish-npm.yml`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/blob/main/.github/workflows/publish-npm.yml) is switched off (the repository variable
  `NPM_TRUSTED_PUBLISHING` is not set). If it is ever switched on, npm itself refuses a version that exists.

The image check protects versions released from the commit that added it onward. A re-run uses the workflow file as it
was when the run first started, so the `publish-images` runs of
[`v0.4.4`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/50751050106) (started 2026-12-21) and [`v0.5.0`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/runs/52445304192) (started
2026-12-29) do not have it: **do not press Re-run jobs on those two.** A re-run there would build a new image and move
the version tag to it, and the `v0.4.4` one would also move `latest` back to that older version. GitHub allows a re-run
for [30 days after a run started](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs),
so the button goes away by itself on 2027-01-20 for `v0.4.4` and on 2027-01-28 for `v0.5.0`.

| What happened | What a re-run does | What to do |
|---|---|---|
| The image was published, and someone pressed **Re-run jobs** on its `publish-images` run | The job stops at "This version is not already published". Nothing is rebuilt or moved. | Nothing. If a change is needed, release the next version. |
| The step says "could not tell" | Nothing was built or pushed. | Press **Re-run failed jobs**. An answer of "HTTP 429" (too many requests) often means the tag exists, so look at the [Tags page on Docker Hub](https://hub.docker.com/r/hybridcloudworks/img-mo-appliance-app/tags) first. |
| `publish-images` failed before the `vX.Y.Z` image tag was given (the build, the base-image check, the scan or the attestation) | It builds a new image and finishes. | If the cause was outside the repository (an outage), press **Re-run failed jobs**. Docker Hub keeps the first image as a digest that no tag points at; nothing uses it. If the cause is in the code or a workflow, a re-run cannot pick up a fix, because it runs the tagged commit: release the next patch version. |
| `publish-images` failed after the `vX.Y.Z` image tag was given | It stops: the version is published. | Nothing: the image is out, scanned and attested. Only the extra `sha-<commit>` tag, the move of `latest`, or the run's summary can be missing; the digest is on the Tags page. |
| The `release` job of `release-cli` failed and left a draft | It stops and says the tag already has a draft. | The job's message says what to do: delete that draft on the [Releases page](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases) (the tag stays), then press **Re-run failed jobs**, or release the next version. |
| The `release` job of `release-cli` failed with another message, timed out or was cancelled (it may then leave no message) | If the release is public, it stops and says so. If it is still a draft, it stops and says that. | Look at the [Releases page](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases). Marked **Draft**: delete that entry (the tag stays) and press **Re-run failed jobs**. Not marked Draft: it is published, by the job or by a person, so leave it and never delete it, and check it with the commands below the table: GitHub locks a published release here, and [the tag of a deleted one cannot be used for a release again](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases). |

**Checking a public release by hand.** Use this when the release is public but the `release` job did not finish, because
the check after it (the `post-release` job) then did not run. **Re-run failed jobs** does not start it either: the
`release` job stops at a release that exists. These lines only read; they work in PowerShell and in bash, from a clone of
this repository on `main` with `npm ci` done. Put the version in place of `0.5.0`:

```bash
git fetch --tags origin
node scripts/release-publish.mjs verify-release --repo saulpatinojr/HCW-MigrateOrchestrator_App --tag v0.5.0 --out released --workflow .github/workflows/release-cli.yml --source-ref refs/tags/v0.5.0 --source-digest "$(git rev-parse 'v0.5.0^{commit}')"
npm run packages:verify -- --tarballs released --version 0.5.0
```

They worked when neither prints a line that starts with `error`. Then delete the folder `released`. If one fails, leave the
release as it is and release the next patch version.

"Release the next patch version" means the usual release with the last number raised by one (0.5.1 after 0.5.0): a tag
cannot be moved or used twice. Do not delete a tag on Docker Hub, or a file from a release, to make a re-run pass:
the rebuilt image is a different image, and something may already use the one that was there.

How to rehearse and cut a release: the [release runbook](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/release/).
Image publishing: [Docker Hub image publishing](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/docker-hub/).
Actions are pinned to commit SHAs and Dependabot keeps them current.

</details>

<details>
<summary><strong>Repository map</strong></summary>

| Path | What |
|---|---|
| `packages/domain` · `contracts` · `csv-ingestion` · `evidence-engine` · [`rules/`](rules) | Taxonomy, API contracts, the `resources.csv` parser, versioned rules with Microsoft Learn provenance |
| `packages/classification-engine` · `agents` · `{report,terraform,runbook,artifact}-*` | Decisions, confidence, waves; the orchestrator and Safety Agent; the output bundle |
| `packages/authorization` · `workspace-provider` · `observability` · `azure-discovery` | Levels and the approval gate, workspace abstraction, redacted logging, the `DiscoveryProvider` interface |
| `packages/ui` | The explorer components, published as `@hybridcloudworks/migration-ui` |
| `packages/azure-auth` · `azure-arm` · `azure-execution` | Entra token validation and credentials, Resource Graph and ARM clients, gated Resource Mover. Never published |
| `apps/cli` · `apps/appliance-api` · `apps/appliance-web` · `apps/worker` | Entry points |
| [`infrastructure/`](infrastructure/README.md) | Appliance Dockerfile and Container Apps Terraform |
| [`REQUIREMENTS.md`](REQUIREMENTS.md) · [`WORKING-PLAN.md`](WORKING-PLAN.md) · [`VALIDATION.md`](VALIDATION.md) | Requirement ledger and traceability matrix (read by tests), the phased plan, what was run and what was not |

</details>

## Documentation

The full documentation is on the HCW documentation site at
**[docs.hybridcloudworks.com/apps/migrate-orchestrator](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/)**:
architecture, the editions, the [agents](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/agents/), how rules
are written and [which resource types they cover](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/rules-coverage/),
the appliance deployment guide, the release runbooks and the decision records shared with the lab edition. The lab
edition has its own section: [docs.hybridcloudworks.com/addons/migrate-orchestrator](https://docs.hybridcloudworks.com/addons/migrate-orchestrator/).
This repository keeps no `docs/` folder; `scripts/check-docs-location.mjs`, run by `npm test`, fails if documentation
comes back under one.

## Contributing, security, license

[`CONTRIBUTING.md`](CONTRIBUTING.md) · [`SECURITY.md`](SECURITY.md) (private vulnerability reporting) ·
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) · MIT ([`LICENSE`](LICENSE), [`NOTICE`](NOTICE)).
Coding-agent guidance: [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md).
