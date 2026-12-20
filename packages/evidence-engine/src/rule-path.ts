import path from "node:path";

/**
 * The path of a rule file relative to the rules directory, always with forward slashes. Rule snapshots, reports and the
 * organization-overlay ordering key on this string, so it must not change with the operating system (on Windows
 * `path.relative` returns backslashes). `pathApi` is only for tests, which pass `path.win32` to check the Windows case.
 */
export function portableRulePath(rulesDir: string, file: string, pathApi: Pick<typeof path, "relative" | "sep"> = path): string {
  return pathApi.relative(rulesDir, file).split(pathApi.sep).join("/");
}
