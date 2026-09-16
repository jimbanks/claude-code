---
title: "A Git Repo for Claude Projects and Cowork"
date-modified: 2026-09-16
description: "How to structure one repo that holds system prompts, shared context and snippets across machines."
---

## Repo Structure

```
spades-claude/
├── README.md
├── projects/
│ ├── client-reporting/
│ │ ├── system-prompt.md
│ │ ├── report-template.md
│ │ └── examples/
│ ├── seo-audits/
│ │ ├── system-prompt.md
│ │ └── audit-checklist.md
│ ├── tracking-implementation/
│ │ ├── system-prompt.md
│ │ ├── gtm-base-config.md
│ │ └── pixel-templates/
│ └── content-creation/
│ ├── system-prompt.md
│ └── brand-voice.md
├── cowork/
│ ├── CLAUDE.md
│ └── workflows/
│ ├── prospecting.md
│ └── inbox-triage.md
├── shared/
│ ├── tone-of-voice.md
│ ├── client-list.md
│ ├── platform-notes/
│ │ ├── google-ads.md
│ │ ├── meta-ads.md
│ │ └── microsoft-ads.md
│ └── shopify-ecom-context.md
└── snippets/
	├── datalayer-events.js
	├── meta-pixel-base.html
	└── enhanced-conversions.js
```

## Key Principles

- **`projects/` maps 1:1 to your Claude Projects.** Each subfolder contains the system prompt and knowledge files you paste/upload into that project. When you update a file here, you know exactly what to re-upload.
- **`shared/` is your single source of truth** for context that multiple projects reference (brand voice, client info, platform knowledge). Copy into projects as needed rather than duplicating.
- **`cowork/` holds your CLAUDE.md and workflow instructions** for Cowork sessions. Clone the repo into whatever working directory Cowork points at.
- **`snippets/` is your reusable code library** for tracking implementations, GTM configs, etc.

## Workflow Across Machines

1. **Clone once per machine:** `git clone git@github.com:yourusername/spades-claude.git`
2. **Edit anywhere, push, pull on the other machine.** Standard git flow.
3. **When you update a system prompt or knowledge file**, re-upload it to the corresponding Claude Project manually (there's no API sync for Project knowledge files yet).
4. **For Cowork**, point it at the cloned repo directory or symlink the `cowork/CLAUDE.md` to wherever Cowork expects it.

## Practical Tips

- **Keep files in Markdown.** It pastes cleanly into Claude Projects, renders nicely on GitHub, and diffs well in git.
- **Use a `changelog.md` or git tags** if you want to track which version of a system prompt is live in each project.
- **`.gitignore` any client-sensitive data** you don't want on GitHub (or use a private repo, which you should anyway).
- **Branch per experiment** if you're testing different system prompts for a project, then merge the winner into `main`.

## Quick Start

```bash
mkdir spades-claude && cd spades-claude
git init
mkdir -p projects/{client-reporting,seo-audits,tracking-implementation,content-creation}
mkdir -p cowork/workflows shared/platform-notes snippets
touch README.md shared/tone-of-voice.md cowork/CLAUDE.md
git add . && git commit -m "Initial structure"
```

Then create a private repo on GitHub and push. The main overhead is remembering to re-upload to Claude Projects when you change a knowledge file, but that's a minor trade-off until Anthropic builds a sync mechanism.
