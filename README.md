<p align="center">
  <img src="assets/brand/dojofoo-readme.svg" alt="dojofoo" width="240" />
</p>

<p align="center">
  Installable coding dojos that turn your AI agent into a sensei.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dojofoo"><img src="https://img.shields.io/npm/v/dojofoo?style=flat-square&color=ff0056" alt="npm" /></a>
  <a href="https://github.com/dojofoo/dojofoo/blob/main/LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-green?style=flat-square" alt="FSL-1.1-ALv2" /></a>
</p>

<p align="center">
  <a href="https://dojo.foo/docs">Documentation</a> &middot; <a href="https://dojo.foo/courses">Courses</a> &middot; <a href="ROADMAP.md">Roadmap</a>
</p>

---

Reading tutorials feels like progress. It isn't. You only learn a stack by writing it badly, getting stuck, and figuring out why. dojofoo gives your AI agent the role of a patient sensei: it runs your tests, points at the symptoms when you're stuck, and asks the kind of questions a teacher would — but it never types for you.

## What it does

Open a terminal in your learning folder and run one command with Node.js 24 or newer.

```sh
npx dojofoo
```

Choose **Explore courses** in the dashboard. For a terminal-based workflow, use
`npx dojofoo add dojofoo/effect-ts` to install a course. Run `npx dojofoo install`
if you want to set up the project's coding agent skills.

See [Quickstart](https://dojo.foo/docs/quickstart) for pnpm, Bun and Yarn,
[Standalone](https://dojo.foo/docs/installation) for the local app, or
[Pi Roam](packages/pi-roam-plugin/README.md) to use the same courses in Roam.

The agent follows the kata's `SENSEI.mdx` or `SENSEI.md`, runs your tests, and
reacts to what you wrote. It won't auto-solve the kata. You do the typing.

See the [docs](https://dojo.foo/docs) for installation details, the full command reference, and how to author your own dojo.

## Special thanks

[PaulJPhilp/EffectPatterns](https://github.com/PaulJPhilp/EffectPatterns) — 700+ Effect-TS patterns, useful on its own. Paul's skills work also unblocked the kata authoring loop that made dojofoo possible in the first place.
