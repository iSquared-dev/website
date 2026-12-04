# website

Source for [isquared.dev](https://isquared.dev), the static one-page site of The iSquared Project.

## Structure

- `index.html` — the page (styles are inline)
- `timeline/index.html` — the project timeline page (styles are inline)
- `img/infie.webp` — Infie artwork referenced by the page

## Preview locally

Open `index.html` in a browser, or from this directory:

```bash
npx serve
```

## Deployment

The site is served from a Plesk `httpdocs` folder. Deployment is currently a manual upload of the repo contents to that folder.
