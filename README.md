# Azure Migration Orchestrator

**Appliance and migration intelligence core — the upstream product.**

[![ci](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/ci.yml/badge.svg)](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/ci.yml)
[![security](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/security.yml/badge.svg)](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/security.yml)
[![release](https://img.shields.io/github/v/release/saulpatinojr/HCW-MigrateOrchestrator_App?label=release)](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases)
[![node](https://img.shields.io/badge/node-%3E%3D26-339933?logo=node.js&logoColor=white)](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/decisions/0029-node-26-runtime-floor/)
[![packages](https://img.shields.io/badge/packages-migration--core%20%C2%B7%20migration--ui%20as%20release%20assets-6f42c1?logo=github)](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases/latest)
[![live](https://img.shields.io/website?url=https%3A%2F%2Fmigration.lab.hybridcloudworks.com%2Fapi%2Fhealth&label=try%20it%20at%20%2Ftools%2Fmigration&up_message=live&down_message=down)](https://hybridcloudworks.com/tools/migration)
[![docker hub](https://img.shields.io/badge/docker.io-hybridcloudworks%2Fimg--mo--appliance--app-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/hybridcloudworks/img-mo-appliance-app)
[![license](https://img.shields.io/github/license/saulpatinojr/HCW-MigrateOrchestrator_App)](LICENSE)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17019/badge)](https://www.bestpractices.dev/projects/17019)
[![downstream](https://img.shields.io/badge/downstream-HCW--MigrateOrchestrator__AddOn-6f42c1?logo=github)](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_AddOn)

**New here?** Give it an inventory of an Azure environment and it tells you, resource by resource, how each one can be
moved and what to watch out for, with the evidence behind every answer. You can try that today without installing
anything: [hybridcloudworks.com/tools/migration](https://hybridcloudworks.com/tools/migration) takes the CSV the Azure
portal exports and shows the plan. This repository is the full product behind it, for teams that want the same
answers from a live, signed-in view of their own estate.

For every Azure resource in an estate, the engine answers *how it moves*: ARM move, Resource Mover, Azure Migrate or another
service, ASR (DR only), a database or data mechanism, recreate the infrastructure, migrate the data separately, rebuild
identity / network / DNS / configuration — or retain, retire, replace, redesign, escalate. Each answer carries evidence,
missing information, a confidence band, prerequisites, risks, validation and rollback steps, and generated Terraform,
PowerShell, CLI and runbooks. "Unsupported" is never the final answer.

This repository holds the **appliance** — authenticated, read-only-by-default assessment of real Azure estates with
approval-gated planning — together with the engine it is built on: taxonomy, versioned Microsoft-Learn-sourced rules,
classification, 19 bounded agents and a Safety Agent, report and infrastructure generators, the `amo` CLI and the React
explorer components. It builds and runs on its own.

Who can use the appliance: every call except the health and agent-list routes needs a valid Microsoft Entra token **that
carries an app role** (`Migration.Read`, `Migration.Plan`, `Migration.Execute` or `Migration.Execute.Destructive`; the lowest, `Migration.Read`, is assess only). A valid token with no
role, or an unknown one, is answered with 403; there is no default access for a signed-in user. Terraform also turns on
"assignment required" for the Entra application as a first layer (the role check in the API is the authoritative control). See
[the appliance deployment guide](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/appliance-deployment/) (sections 2 and 2d) and ADR-0031 and ADR-0032. **The Terraform has been applied to one sandbox subscription (first on 2026-10-26, again on 2026-10-27 to move to the `v0.4.1` image), not to production:** on 2026-10-27 the environment and the database server were up and the API answered over 443 with no restarts when checked; no signed-in call has been tested (section 5 of that guide). The sandbox was deleted on 2026-10-27 after these checks, so they cannot be repeated against it. The Container Apps environment is a workload-profile environment, [issue 82](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/issues/82).

> **Status:** reference implementation, not production. Sign-in, Resource Graph and Resource Mover are implemented against
> REST with fakes in tests; none of them has been run against a live tenant (the only live check so far is one sandbox deployment of the Terraform, which made no signed-in call). Every limitation is recorded in
> [`VALIDATION.md`](VALIDATION.md).

## The two repositories

```mermaid
flowchart LR
  subgraph App["saulpatinojr/HCW-MigrateOrchestrator_App — upstream product"]
    E[Engine packages<br/>domain · rules · classification · agents · generators]
    U[UI components<br/>packages/ui]
    C[amo CLI]
    A[Appliance<br/>Entra · Resource Graph · Resource Mover · API · web · worker]
    E --> A
    U --> A
  end
  subgraph Addon["saulpatinojr/HCW-MigrateOrchestrator_AddOn — downstream web-front edition"]
    L[CSV lab API]
    H[Pane app apps/lab-web + Playwright e2e]
  end
  W["hybridcloudworks.com /tools/migration (pane)"]
  E -- "@hybridcloudworks/migration-core" --> L
  U -- "@hybridcloudworks/migration-ui" --> H
  A -- "appliance image (Docker Hub, by digest)" --> AZ[(Azure Container App)]
  C -- "release binaries + checksums" --> R[(GitHub Releases)]
  L -- "lab image (Docker Hub, by digest)" --> V[(lab host)]
  W -- "sandboxed frame, same-origin /api/*" --> L
  App -. "release tag → core-update PR<br/>compatible = addon tests + e2e pass" .-> Addon
```

| Repository | Role | Publishes |
|---|---|---|
| **`HCW-MigrateOrchestrator_App`** (this one) | Upstream: engine, rules, CLI, UI components, appliance. Freestanding. | `@hybridcloudworks/migration-core`, `@hybridcloudworks/migration-ui`, CLI binaries, appliance image |
| [`HCW-MigrateOrchestrator_AddOn`](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_AddOn) | Downstream: the slim web-front edition — CSV lab API and the pane framed at hybridcloudworks.com/tools/migration. Freestanding in deployment; depends on the two package tarballs attached to this repository's GitHub Release of each `v*` tag, pinned by URL and integrity hash and adopted through its `core-update` workflow. | Lab image |

**Updates flow downstream.** Every release here is picked up by the addon's `core-update` workflow, which installs the
release's package tarballs, runs the addon's unit tests and browser e2e, and opens a pull request bumping the pin labelled
`compatible` or `needs-adaptation`. Nothing is ever consumed from `main`. The Azure clients never leave this repository,
so the addon is technically unable to reach Azure. Decision records: [ADR-0028](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/decisions/0028-appliance-upstream-web-front-downstream/),
[ADR-0008](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/decisions/0008-hard-edition-boundary-the-demo-cannot-construct-an-azure-provider/).

## Quick start

Requires Node 26 or newer ([ADR-0029](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/decisions/0029-node-26-runtime-floor/)) or the devcontainer. Check yours first with `node --version`; it must print `v26` or higher. The repository's `.npmrc` sets `engine-strict=true`, so `npm ci` on an older Node stops with an "Unsupported engine" error instead of carrying on.

```bash
npm ci && npm test                       # build, assemble the publishable packages, run the tests
npm run rules:validate                   # 35 rules, checksummed snapshot
npm run packages:verify                  # pack both packages and exercise them from an empty consumer project
node apps/cli/dist/main.js assess --csv samples/resources-csv/sample-resources.csv --out ./out --region westus3 --zip
npm run web:build                        # appliance web UI (Vite + React + MSAL)
docker compose -f docker-compose.appliance.yml up --build
```

PowerShell: `npm ci; npm test; npm run rules:validate; node apps/cli/dist/main.js assess --csv samples/resources-csv/sample-resources.csv --out .\out --region westus3 --zip`

No Node at run time: download `amo-linux-x64`, `amo-darwin-arm64` or `amo-windows-x64.exe` and its `SHA256SUMS-*.txt` from
the [latest release](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/releases/latest), then
`./amo-linux-x64 assess --csv inventory.csv --out ./out --region westus3`.

## Repository map

| Path | What |
|---|---|
| `packages/domain` · `contracts` · `csv-ingestion` · `evidence-engine` · [`rules/`](rules) | Taxonomy, API contracts, hardened `resources.csv` parser, versioned and checksummed rules with Microsoft Learn provenance |
| `packages/classification-engine` · `agents` · `{report,terraform,runbook,artifact}-*` | Decisions, confidence, waves; orchestrator and Safety Agent; the output bundle |
| `packages/authorization` · `workspace-provider` · `observability` · `azure-discovery` | Levels and approval gate, Coder abstraction, redacted logging, the `DiscoveryProvider` **interface** |
| `packages/ui` | The explorer components, published as `@hybridcloudworks/migration-ui` |
| `packages/azure-auth` · `azure-arm` · `azure-execution` | Entra token validation and credentials, Resource Graph / ARM validate-move / scope clients, gated Resource Mover. **Never published** |
| `apps/cli` · `apps/appliance-api` · `apps/appliance-web` · `apps/worker` | Entry points |
| `scripts/assemble-packages.mjs` → `dist-packages/` | Builds the two npm packages from the workspaces (part of `npm run build`) |
| [`infrastructure/`](infrastructure/README.md) | Appliance Dockerfile and Container Apps Terraform |
| [`REQUIREMENTS.md`](REQUIREMENTS.md), [`WORKING-PLAN.md`](WORKING-PLAN.md), [`VALIDATION.md`](VALIDATION.md) | Requirement ledger and traceability matrix (read by tests), the phased plan, and what was run and what was not. The long-form documentation (architecture, agents, rules, deployment, release runbooks and the decision records shared with the AddOn) is on the [HCW documentation site](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/); this repository has no `docs/` folder |

## Releases and artifacts

A `v*` tag publishes the CLI binaries and the two packages, only after the checks pass. The appliance image is the one
artifact that does **not** ship with every tag; the next section says exactly which tags have one.

| Artifact | Where | Gate |
|---|---|---|
| Appliance image | `docker.io/hybridcloudworks/img-mo-appliance-app` | Built locally, scanned (Trivy, HIGH/CRITICAL fixed), then pushed through the Docker OIDC connection with provenance and SBOM ([Docker Hub image publishing](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/docker-hub/)). Deploy by digest, never by tag. **Only for a tag pushed while the repository variable `DOCKERHUB_ENABLED` is `true`** (see "Which tags have an appliance image"). Terraform refuses any `image_ref` that is not an exact digest |
| CLI binaries | GitHub Releases, three platforms, with `SHA256SUMS-*.txt`, signed build provenance (also attached to the release as `amo-<version>.intoto.jsonl`, ADR-0035) and a signed CycloneDX SBOM (`amo-cli-<version>.cdx.json`) | Each binary smoke-tested (`rules validate` + a sample `assess`) |
| `@hybridcloudworks/migration-core`, `@hybridcloudworks/migration-ui` | GitHub Release assets (`hybridcloudworks-migration-{core,ui}-<version>.tgz`) with signed build provenance and a signed CycloneDX SBOM (`hybridcloudworks-migration-packages-<version>.cdx.json`); the downstream edition pins them by URL and hash. npm publishing is optional ([npm publishing](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/npm-publishing/)) | Clean-consumer gate (`npm run packages:verify`) against the packed tarballs before release and again against the released tarballs |

The GitHub Release is created by one job, as a draft, and made public only after the files and their attestations have been checked; the tag, the package version and `main` must agree before the release workflow builds anything. The release, npm and image workflows start from the same tag and run independently of each other (npm can publish even if the release run fails), each with its own version check first. How to rehearse a release without publishing, how to cut one and what to do when a step fails: [the release runbook](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/release/) (design: ADR-0034).

### Which tags have an appliance image

An image exists for a `v*` tag only if the `publish-images` workflow ran (not "skipped") for that tag. It runs only when the
repository variable `DOCKERHUB_ENABLED` is `true` when the tag is pushed; with it unset the job is skipped, not failed.
State on 2026-12-18, read from Docker Hub's tag records (ticket #42, closed):

| Tag | Appliance image on Docker Hub |
|---|---|
| `v0.2.0`, `v0.2.1` | None. These were pushed to GitHub Container Registry, before the move to Docker Hub on 2026-10-10 ([Docker Hub image publishing](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/docker-hub/)) |
| `v0.3.0`, `v0.3.1` | None. `publish-images` was skipped for both because the variable was not set (the tags exist and cannot be changed) |
| `v0.4.0` | Yes: `docker.io/hybridcloudworks/img-mo-appliance-app@sha256:b93797b971a013cef83e8f7db5a0f8aa6f3fadbec2805c26674ca280b20a2cea`. **Do not deploy it to Azure:** it cannot start against an Azure database (fixed in `v0.4.1`) |
| `v0.4.1` | Yes: `docker.io/hybridcloudworks/img-mo-appliance-app@sha256:38a8b58436fe75d195119b3e085e0251c8891df42ba80a4a7dddff769668098d`, built by the `publish-images` run for the tag; its signed build record verifies |
| `v0.4.3` | Yes: `docker.io/hybridcloudworks/img-mo-appliance-app@sha256:38221486b9c77b44a42afaf654ad590d9ad062b1137d28f7149870751349886b`, pushed on 2026-11-23 by the `publish-images` run for the tag. `v0.4.2` has no image: its tag landed on a commit the release check refused, so nothing was published and the release went out as `v0.4.3` |

To check a tag yourself: open the [publish-images runs](https://github.com/saulpatinojr/HCW-MigrateOrchestrator_App/actions/workflows/publish-images.yml)
and confirm the run for that tag says "success" and ends with a line `docker.io/hybridcloudworks/img-mo-appliance-app@sha256:...`;
then check the signature of that exact digest (PowerShell or bash, with the digest from the run summary):

```bash
gh attestation verify oci://docker.io/hybridcloudworks/img-mo-appliance-app@sha256:<digest-from-the-run-summary> --repo saulpatinojr/HCW-MigrateOrchestrator_App
```

If the run for a tag says "skipped", that tag has no image: use the latest tag that has one, or the owner steps in
[Docker Hub image publishing](https://docs.hybridcloudworks.com/apps/migrate-orchestrator/docker-hub/).

Actions are pinned to commit SHAs; Dependabot keeps them current.

## Principles baked into code

Read-only default · the web-front edition is technically unable to reach Azure · infrastructure, identity, configuration
and data are decided separately · migration ≠ DR (ASR is never a default migration tool) · unknown stays unknown · low
evidence never yields high confidence · every output is labelled, hashed and traceable to rule versions · nothing
generated is "production-ready" until validated · deterministic rules decide; language models never decide.

## Documentation

The long-form documentation lives on the HCW documentation site, at
<https://docs.hybridcloudworks.com/apps/migrate-orchestrator/>: the architecture, the editions, the 19 migration agents,
how rules are written and which resource types they cover, the appliance deployment guide, the release runbooks, the
owner's decision log and the numbered decision records (ADRs) shared with the AddOn. It is written in the
`docs/apps/migrate-orchestrator/` folder of the website repository
[saulpatinojr/HCW-HybridCloudWorks](https://github.com/saulpatinojr/HCW-HybridCloudWorks) (owner decision 2026-12-20:
the wiki is retired, and `docs/` here is not for documentation). This repository keeps no `docs/` folder;
`scripts/check-docs-location.mjs`, run by `npm test`, fails if Markdown comes back under one.

## Contributing, security, license

[`CONTRIBUTING.md`](CONTRIBUTING.md) · [`SECURITY.md`](SECURITY.md) (private vulnerability reporting) ·
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) · MIT ([`LICENSE`](LICENSE), [`NOTICE`](NOTICE)).
Coding-agent guidance: [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md).
