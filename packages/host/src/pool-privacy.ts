import { DEFAULT_OPENROUTER_PRIVACY, PoolPrivacySchema, type PoolPrivacy } from "@iris/protocol";

/**
 * The OpenRouter retention setting from pool.json's `privacy` object. Absent means the default
 * (deny, ZDR), which setup has always written. A value that does not parse is reported as the
 * weaker setting, so the label never claims more privacy than the config states.
 */
export function openRouterPrivacyFrom(privacy: Record<string, unknown> | undefined): PoolPrivacy {
  if (privacy?.openrouter === undefined) return DEFAULT_OPENROUTER_PRIVACY;
  const parsed = PoolPrivacySchema.safeParse(privacy.openrouter);
  return parsed.success ? parsed.data : { dataCollection: "allow", zdr: false };
}
