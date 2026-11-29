// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';

const repo = 'https://github.com/Mark7888/recipes-vault';

// Published to GitHub Pages as a project site, so every page lives under
// /recipes-vault/. Links inside pages must include that prefix.
export default defineConfig({
	site: 'https://mark7888.github.io',
	base: '/recipes-vault',
	integrations: [
		starlight({
			title: 'RecipeVault',
			description:
				'A self-hosted, invite-only recipe box. Capture recipes from any website, ad-free and under your control.',
			logo: { src: './src/assets/logo.png' },
			favicon: '/favicon.ico',
			social: [{ icon: 'github', label: 'GitHub', href: repo }],
			editLink: { baseUrl: `${repo}/edit/master/docs/site/` },
			lastUpdated: true,
			customCss: ['./src/styles/custom.css'],
			plugins: [starlightLinksValidator()],
			sidebar: [
				{
					label: 'Start here',
					items: ['getting-started', 'how-it-works'],
				},
				{
					label: 'Using RecipeVault',
					items: [
						'guides/install-the-app',
						'guides/capture',
						'guides/edit',
						'guides/library',
						'guides/cooking',
						'guides/shopping-list',
						'guides/collections',
						'guides/sharing',
						'guides/ai-assistant',
						'guides/settings',
					],
				},
				{
					label: 'Run your own server',
					items: [
						'self-hosting/docker',
						'self-hosting/configuration',
						'self-hosting/reverse-proxy',
						'self-hosting/admin',
						'self-hosting/ai',
						'self-hosting/operations',
					],
				},
				{
					label: 'Reference',
					items: ['supported-sites', 'faq'],
				},
				{
					label: 'Contributing',
					items: ['contributing/development'],
				},
			],
		}),
	],
});
