/**
 * Product editions. The lab edition (the CSV-only edition the website's add-on runs) is technically unable to reach
 * Azure or execute operations; the enterprise edition is the appliance.
 */
export type Edition = "enterprise" | "lab";

/**
 * The old name of the lab edition, accepted as an input for one release so that callers written against it keep
 * compiling. It is normalised to `"lab"` by {@link normalizeEdition}; nothing this package produces says `"demo"`.
 * @deprecated Use `"lab"`. Accepted until the release after the one that introduced `"lab"`.
 */
export type LegacyEdition = "demo";

/** Map an edition input, old name included, to the edition the engine uses. Anything other than `"enterprise"` is the lab. */
export function normalizeEdition(edition: Edition | LegacyEdition): Edition {
  return edition === "enterprise" ? "enterprise" : "lab";
}

export const APPLICATION_VERSION = "0.1.0";
