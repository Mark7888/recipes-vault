---
title: Supported sites
description: Which websites RecipeVault can capture, and how.
---

**Most recipe websites work**, including ones RecipeVault has never seen: they embed the recipe as
schema.org structured data (JSON-LD) for search engines, and RecipeVault reads that.

These sites have a parser of their own, because their structured data is missing or incomplete:

| Site | Notes |
|---|---|
| `cookpad.com` | |
| `mindmegette.hu` | |
| `nosalty.hu` | |
| `receptneked.hu` | |
| `sobors.hu` | |
| `streetkitchen.hu` | |

The `www.` prefix doesn't matter.

## When a site doesn't work

If a capture comes back with only a title and images, the page had no recipe RecipeVault could
read. You can:

- fill in the recipe yourself in the editor;
- [have the AI read the page](/recipes-vault/guides/ai-assistant/#parse-a-page-with-ai), if the
  admin has enabled the assistant for you;
- add a parser for the site — see [Development](/recipes-vault/contributing/development/#adding-a-site-parser).

Some sites block automated requests altogether; nothing on RecipeVault's side can fix that.
