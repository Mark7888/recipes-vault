---
title: How it works
description: What happens when you capture a recipe, and where your data lives.
---

RecipeVault is one Node.js (Express) service that serves both the API and the React web app,
backed by a PostgreSQL database. Uploaded and captured images are stored on disk in a Docker
volume. Nothing is sent anywhere else — unless you configure the optional AI assistant, which
talks to [OpenRouter](https://openrouter.ai).

## Capturing a recipe

When you give RecipeVault a link, the **server** fetches the page (not your browser) and runs it
through a chain of parsers, stopping at the first one that finds a recipe:

1. **A site parser** written for that website. A handful of sites, mostly Hungarian ones, publish
   recipes without usable structured data, so they get one of their own. A site parser that finds
   no ingredients and no steps (usually because the site was redesigned) hands over to the next
   step. → [Supported sites](/recipes-vault/supported-sites/)
2. **Structured data.** Most recipe sites embed a schema.org `Recipe` in JSON-LD for search
   engines. RecipeVault reads the same thing — which is why it works on sites it has never heard
   of.
3. **The fallback.** Neither found anything: the recipe gets the page title and up to 15 large
   images, and you fill in the rest — or let the
   [AI read the page](/recipes-vault/guides/ai-assistant/#parse-a-page-with-ai) instead.

Where a page groups its ingredients or steps under headings ("For the dough", "For the filling"),
the recipe keeps them as [sections](/recipes-vault/guides/edit/#sections).

Images are downloaded and stored with the recipe, so a recipe keeps working when the original
page changes or disappears. The original link is kept as **Original recipe**.

Every fetch goes through the same guard: only `http` and `https`, no private or internal
addresses, a timeout (10 s) and a size cap (10 MB).

## Who sees what

- **Your recipes** are yours. Nobody else sees them unless you put them in a collection you
  share, share your recipe book, or create a public share link.
- **Collections** have members with a role: **Owner** (one per collection), **Editor** (adds and
  removes recipes) and **Viewer** (reads). → [Collections](/recipes-vault/guides/collections/)
- **Share links** (`/shared/<token>`) can be opened by anyone who has the link, without an
  account. Search engines are told not to index them.
- **The admin** has no account in the app and cannot read anyone's recipes. They manage invites,
  password-reset links, users and per-user AI access.

## Signing in

Sign-in gives the browser a short-lived access token and a long-lived refresh token in an
`httpOnly` cookie, so you stay signed in on a device until you log out. State-changing requests
are protected against cross-site request forgery, and sign-in, registration and password-reset
attempts are rate limited.
