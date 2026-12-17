/**
 * The marketplace text of an integration in the reader's language. The registry
 * keeps the English source, which the MCP tools read; the app shows the entry
 * under `labels.integrations.items`. Only house names ("Other job sites") are
 * translated: the rest are brands.
 */
type IntegrationTranslator = {
  (key: string): string;
  has: (key: string) => boolean;
};

export function localizeIntegration<
  T extends { slug: string; name: string; description: string; detail: string },
>(integration: T, t: IntegrationTranslator): T {
  const key = `items.${integration.slug}`;
  return {
    ...integration,
    name: t.has(`${key}.name`) ? t(`${key}.name`) : integration.name,
    description: t(`${key}.description`),
    detail: t(`${key}.detail`),
  };
}
