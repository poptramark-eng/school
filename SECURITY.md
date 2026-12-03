# Security policy

## Secrets

Never commit credentials, API tokens, database URLs containing passwords, private keys, environment files or local Worker variable files. Use Cloudflare Worker Secrets for private runtime credentials and GitHub Actions secrets only for CI/CD credentials that are required.

The repository is public. Treat every committed value as public.

## Data handling

Do not use production learner records in local development or automated tests. Preserve original assessment submissions and do not introduce destructive data operations without an approved migration and recovery plan.

## Reporting a vulnerability

Do not publish exploitable details in a public issue. Contact the repository owner privately with a concise description and reproduction steps.
