import { useState } from 'react';
import { Button } from '@dojofoo/uix/components/button';
import { SegmentedControl } from '@dojofoo/uix/components/segmented-control';
import { CommandCopy } from '@dojofoo/uix/web/site';
import { AGENT_PROMPT } from './install-prompt';

const runners: Record<string, string> = {
  npx: 'npx dojofoo',
  pnpm: 'pnpm dlx dojofoo',
  Bun: 'bunx dojofoo',
  Yarn: 'yarn dlx -p npm npx dojofoo',
};

export function InstallCommand({ setup = false }: { setup?: boolean }) {
  const [runner, setRunner] = useState('npx');
  const command = runners[runner] + (setup ? ' install' : '');
  const [promptCopied, setPromptCopied] = useState(false);
  const copyPrompt = async () => {
    await navigator.clipboard.writeText(AGENT_PROMPT);
    setPromptCopied(true);
    window.setTimeout(() => setPromptCopied(false), 2000);
  };
  return <div className="not-prose grid min-w-0 gap-3">
    <SegmentedControl kind="tabs" fill label="Package runner"
      options={Object.keys(runners)} value={runner} onChange={setRunner} />
    <CommandCopy key={command} command={command} className="[&_code]:bg-transparent! [&_code]:px-0!" />
    {setup && <div className="flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
      <span>Or have your agent install it</span>
      <Button variant="ghost" size="sm" aria-live="polite" onClick={() => void copyPrompt()}>{promptCopied ? 'Copied' : 'Copy Prompt'}</Button>
    </div>}
  </div>;
}
