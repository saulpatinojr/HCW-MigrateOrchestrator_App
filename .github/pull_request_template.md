## Summary

<!-- What changes and why. Link the requirement ledger IDs (REQUIREMENTS.md) this affects. -->

## Verification

- [ ] `npm test` — result:
- [ ] `npm run rules:validate` — result:
- [ ] Golden files regenerated deliberately (`npm run goldens:update`) and the diff reviewed — or not applicable
- [ ] Checks not run and why:
- [ ] If agents (`packages/agents/src/definitions.ts`) or rules changed: the documentation site's pages regenerated from a sibling checkout of the website repository (bash, run here after `npm run build`): `node scripts/generate-agent-docs.mjs --out ../HCW-HybridCloudWorks/docs/apps/migrate-orchestrator/agents.md && node scripts/generate-rules-coverage.mjs --out ../HCW-HybridCloudWorks/docs/apps/migrate-orchestrator/rules-coverage.md`, and the change opened as a pull request in `saulpatinojr/HCW-HybridCloudWorks` — or not applicable

## Rules (if `rules/**` changed)

- [ ] Microsoft Learn sources added/updated with `retrievedOn`
- [ ] `amo rules report` output pasted below
- [ ] `rules/snapshots/current.json` regenerated

## Infrastructure (if `infrastructure/**` changed)

- [ ] `terraform fmt -check` / `validate` output or iac-validate run link
- [ ] No privileged containers, Docker socket exposure or secrets introduced

## AI provenance

- [ ] Code created or changed by an AI coding partner (GitHub Copilot / Claude / Codex) — reviewer applies `.github/skills/coordinate-ai-code-handoff`
