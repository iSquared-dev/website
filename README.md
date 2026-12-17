# website

Source for [isquared.dev](https://isquared.dev), the static site of The iSquared Project.

## Structure

- `index.html` — the home page (styles are inline)
- `timeline/index.html` — the project timeline, served at `/timeline/`
- `feedback/index.html` — the prototype usability survey, about 3 minutes, served at `/feedback/`
- `privacy/index.html` — the privacy policy, served at `/privacy/`
- `img/infie.webp` — Infie artwork referenced by the home page
- `prototype/` — the built static i² IDE prototype, served at `/prototype/`
- `prototype/BUILD-INFO.md` — the source commit this `prototype/` folder was built from

The built prototype already links **Send feedback** to `https://isquared.dev/feedback/`, in the header and at the end of the Meet Infie tour. Its end-of-session form does not open this page. That form posts on its own to the same inbox with the subject `[i² Feedback] Session completion`. This repository does not change that app.

## Preview locally

From this directory:

```bash
npx serve
```

Then open `/`, `/timeline/`, `/feedback/`, `/privacy/`, and `/prototype/`.

## Deployment

The site is served from a Plesk `httpdocs` folder. Deployment is a manual upload. The website pages have no build step.

Upload these into `httpdocs`, so they sit at the site root:

- `index.html`
- `timeline/`
- `feedback/`
- `privacy/`
- `img/`
- `prototype/`

Leave `README.md` and `.gitignore` out of `httpdocs`. They are not part of the site.

Keep `prototype/` as its own folder. The app must be served at `https://isquared.dev/prototype/`, with scripts and styles loading from `/prototype/assets/`. Do not copy the files inside `prototype/` onto the `httpdocs` root.

### Replace `prototype/` on a new build

The files in `prototype/` (except `BUILD-INFO.md`) are the static output of `apps/i2-ide-prototype` in [DavidJGrimsley/mrdj-dev-suite](https://github.com/DavidJGrimsley/mrdj-dev-suite). That repository is read-only from here. Do not push to it.

This copy was built from `main` at `b92ffaea220ee175620c5fe110f06f1395e6a3fd`, after [PR #100](https://github.com/DavidJGrimsley/mrdj-dev-suite/pull/100) merged.

1. Clone the source repo and check out the commit to publish. Use `main`.
2. From `apps/i2-ide-prototype`, install and build. That app is its own package (not the monorepo workspace). It needs Node 22+ and pnpm 10.34.3, pinned in the app's `.mise.toml`. See `docs/hosted-build.md` and `package.json`.

   ```bash
   pnpm install --frozen-lockfile --ignore-scripts
   node scripts/build-hosted.mjs --base /prototype/
   ```

   On `main` at `b92ffaea220ee175620c5fe110f06f1395e6a3fd`, `package.json` still lists a `pnpm.overrides` entry for Vite that is not recorded in `pnpm-lock.yaml`, so a frozen install stops until that `pnpm` block is removed for the install. Vite is already locked at 6.3.5. Restore `package.json` before building. Use pnpm 10.34.3 directly (`npx pnpm@10.34.3`); the monorepo root still pins pnpm 8.14.0, and Corepack will follow that pin if you run `pnpm` from the app directory.

3. The static files are written to `dist-hosted/web`.
4. In this repo, delete the previous contents of `prototype/` and copy everything inside `dist-hosted/web` into `prototype/`.
5. Update `prototype/BUILD-INFO.md` with the source repo, branch, exact commit SHA, the build command, and the build date. Drop the unmerged-PR note once the build comes from `main`.
6. Upload the replaced `prototype/` folder to Plesk `httpdocs`, overwriting the old folder.

Do not commit `node_modules` or `dist-hosted` from the source app. Only `dist-hosted/web`, plus `BUILD-INFO.md`, belongs in `prototype/`.
