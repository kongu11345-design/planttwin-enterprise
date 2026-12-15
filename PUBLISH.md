# Publishing PlantTwin to GitHub

Target account: **kongu11345@gmail.com**

The workspace has **no GitHub credentials stored** (no `gh` CLI, no `GITHUB_TOKEN`,
no entry in Git Credential Manager, no SSH key, no `origin` remote), so the push
cannot complete unattended. Everything else is prepared: local history is
committed and a standalone PlantTwin branch exists.

## One command (recommended)

Sign in to GitHub as `kongu11345@gmail.com` in your browser, then from the
workspace root:

```powershell
powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1
```

What it does:

1. Rebuilds `planttwin-release` with `git subtree split --prefix=planttwin`, so
   **only** the PlantTwin project is published (FitRoute / other workspace
   projects are not uploaded).
2. Prompts (hidden input) for a Personal Access Token. Create a classic token
   with `repo` scope here:
   <https://github.com/settings/tokens/new?scopes=repo&description=planttwin-publish>
   -- or leave the prompt blank to use Git Credential Manager's browser sign-in
   (that path assumes you created the empty repository first; the script opens
   the "new repository" page for you).
3. With a token: resolves your GitHub login via `GET /user`, creates
   `planttwin-enterprise` if it does not exist (public by default, `-Private`
   for private), and pushes `planttwin-release` to `main`. The token is sent in
   a per-command HTTP header and never written into `.git/config`.
4. Prints `PUBLISHED: https://github.com/<login>/planttwin-enterprise`.

Options:

```powershell
# explicit token (skips the prompt)
$env:GITHUB_TOKEN = "ghp_xxx"; powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1

# different repository name / private
powershell -ExecutionPolicy Bypass -File planttwin\publish-github.ps1 -RepoName planttwin-v3 -Private
```

## Manual route (if you prefer doing it by hand)

1. Create an empty repository named `planttwin-enterprise` at
   <https://github.com/new> while signed in as `kongu11345@gmail.com`.
2. From `C:\Users\rikas\OpenCode-Test`:

```powershell
git subtree split --prefix=planttwin -b planttwin-release
git remote add origin https://github.com/<your-login>/planttwin-enterprise.git
git push -u origin planttwin-release:main
```

Git Credential Manager will pop a browser window to sign in. If you would
rather use the workspace repo as-is (includes other projects): skip the
`subtree split` line and push the current `master`.

## What is in the published branch

- `README.md` -- feature overview, routes, process model, sensor audit rules,
  accent system, material replicas.
- `docs/screenshots/` -- refreshed captures: dashboard, simulator, fault
  investigation, sensor health, 3D plant materials, accent picker, themes.
- `apps/api` -- FastAPI backend (21 tables, process engine, PID, software PLC,
  commissioning, sensor health audit, 30+ twin endpoints) + pytest + smoke.
- `apps/web` -- React 19 / Vite / React Three Fiber frontend, 28 routes.
- `START.bat` -- one-click local launcher (API 8000 + web 4173).
- `Dockerfile`, `docker-compose.yml`, `.github/workflows/planttwin-ci.yml`.

Note: the GitHub link is source + documentation. The backend needs to run for
the live pages, so the prototype is launched locally with `START.bat` (or
`docker compose up --build`); GitHub Pages alone cannot host the FastAPI
process.
