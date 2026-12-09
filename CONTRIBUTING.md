# Contributing to HAOne

Contributions to HAOne are welcome in the form of bug reports, documentation, UI improvements, or code changes. Before starting work on a larger change, open an [issue](https://github.com/fofajardo/haone/issues) or check with the project maintainers first.

## Reporting Bugs

Search the [issues page](https://github.com/fofajardo/haone/issues) to see if the bug has already been reported. If not, open a new issue and include:

- Steps to reproduce the bug.
- Expected vs. actual behavior.
- The role you were signed in as (resident or officer) and the browser or device used.
- Screenshots or console errors if helpful. Redact any resident personal information before uploading.

## Code Contributions

1. Branch off `development` and open your pull request against `development`.
2. Use `pnpm` for all package operations. Do not commit lockfiles from `npm` or `yarn`.
3. Run type-checking and formatting before pushing:
   ```bash
   pnpm check
   pnpm lint
   ```
   You can auto-format with `pnpm format`.
4. If your change adds or modifies database tables, views, or RLS policies, include a Supabase migration under `supabase/migrations/`.
5. Update `README.md`, the `.env.example` file, or the relevant file under `docs/` if you add environment variables, change setup steps, or alter behavior.
6. Use [Conventional Commits](https://www.freecodecamp.org/news/how-to-write-better-git-commit-messages/) for commit messages (e.g., `feat: ...`, `fix: ...`, `refactor: ...`, `chore: ...`).
7. Never commit secrets, `.env` files, or any files containing actual resident data (such as `seed.sql` or CSV exports).
8. Disclose any use of AI tools in your pull request description, and make sure you have reviewed and tested the generated code yourself.

## Conduct

Be respectful in issues, pull requests, and discussions. Harassment, personal attacks, and sharing personal information without permission are not allowed. Maintainers may remove content or revoke access for violations.
