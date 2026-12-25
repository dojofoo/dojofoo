/**
 * The literal one-shot bootstrap prompt the user copies from the frontpage.
 * Imported by the install-command UI component and by the e2e suite, so
 * any rewording is reflected in both surfaces simultaneously.
 */
export const AGENT_PROMPT =
  "fetch https://dojo.foo/llms.txt and follow it to set up dojos in this project";

export const runners: Record<string, string> = {
  npx: 'npx dojofoo',
  pnpm: 'pnpm dlx dojofoo',
  Bun: 'bunx dojofoo',
  Yarn: 'yarn dlx -p npm npx dojofoo',
};
