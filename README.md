# Beacon Blinds landing page

Motorized-shades landing page for Beacon Blinds, with orange brand accents, Google and Facebook review badges, a customer-review carousel, an interactive Central Texas service-area map, and a consultation form.

The installation gallery uses fourteen photos in a looping carousel with a large center image, smaller side images, orange arrows, photo selectors, keyboard navigation, touch swiping, and reduced-motion support.

The hero plays a muted, 24-second loop edited from four client-supplied installation videos, with a pause button and a real installation photo fallback for reduced motion, data saving, or playback failures.

## Run locally

Requires Node.js 20 or newer. No package installation is needed.

```sh
cd motorized-shades
node server.mjs
```

Open http://127.0.0.1:4318/.

## Validate

```sh
node --test motorized-shades/consultation.test.mjs motorized-shades/consultation-http.test.mjs motorized-shades/turnstile.test.mjs motorized-shades/tracking.test.mjs
python3 motorized-shades/scripts/build-service-boundary.py
```

Form tests use mock requests and do not send a live lead.

## Project layout

- `motorized-shades/dist/`: page, styles, browser scripts, images, fonts, and Leaflet map assets.
- `motorized-shades/server.mjs`: local preview server and consultation API route.
- `motorized-shades/consultation.mjs`: validated forwarding to Beacon's contact endpoint.
- `motorized-shades/content/`: transcribed customer reviews.
- `motorized-shades/scripts/`: reproducible service-area boundary generation.

See [project notes](motorized-shades/README.md) for asset sources and implementation details. Netlify publishes `motorized-shades/dist` using the root `netlify.toml` and runs the consultation backend through `netlify/functions/consultation.mjs` at `/api/consultation`. The Node server remains available for local preview. The preview currently uses `noindex,nofollow`.

## Netlify

The `beaconblindsland` project is connected to `main` in this repository. Netlify runs the mock-based form tests before publishing and bundles the serverless consultation function. The function checks request origin, body size, content type, and contact details before forwarding a valid lead to Beacon’s existing contact endpoint. Each forwarded lead declares `campaignTag: "google_landing_page"`, which becomes the GoHighLevel tag on the contact — without it this traffic reaches the CRM as `direct`, because the main site reads attribution from a browser cookie that a server-to-server post cannot carry. This repository owns that name: `cody-del/beacon-blinds-rebuild` validates the shape (lowercase slug, 2-40 characters) and passes it through verbatim, so renaming the campaign is a change here alone. GoHighLevel matches tags literally, so the string written here is exactly what the CRM workflows must filter on. A live test lead sent on September 29, 2026 was accepted by both this function and Beacon's contact endpoint. Its arrival in GoHighLevel has not been confirmed yet.

## Cloudflare Turnstile

`motorized-shades/dist/form.js` adds an invisible Cloudflare Turnstile human check to the consultation form on both pages; visitors only see a checkbox if Cloudflare wants one. `motorized-shades/turnstile.mjs` checks the token in the Netlify function before anything reaches GoHighLevel, refuses the lead with a 403 when the token is missing or refused, and never passes the token on. If Cloudflare can't be reached (3-second timeout, HTTP error or a non-JSON answer), the lead goes through rather than being lost.

- Widget: "Beacon Blinds lead forms" in the gbp@shadestrategy.com Cloudflare account (Managed mode, shared with beaconblinds.com).
- Site key: `0x4AAAAAAF2pY6JkEWdgaHa3` (public, in `form.js`), used only on `go.beaconblinds.com`. Every other host, such as deploy previews and localhost, uses Cloudflare's always-pass test key `1x00000000000000000000AA` and needs no secret.
- Secret: the Netlify variable `TURNSTILE_SECRET_KEY` on `beaconblindsland` (Production context, Functions scope, marked secret). Without it the check is off. Netlify functions read it at deploy time, so redeploy after setting it.
- Placement (2026-12-12): When Cloudflare does ask for a tick, the widget appears directly below the submit button (still inside the form), with a short polite note, “One quick check: tick the box below the button.”, shown during the challenge, then “Checking…” when the challenge leaves interactive mode and “Thanks — check complete.” once Cloudflare's success callback confirms it (2026-12-12; the note never empties mid-challenge, so Cloudflare's box doesn't jump up). A reset (after a send, or to swap an expired token), an expired token or an error clears the note and the widget's spacing, and a later challenge shows the tick note again; above the button it used to push the button down about 65 px after the page had settled, a layout shift the visitor didn't cause. `form.js` adds `.is-interactive` to the widget's box then; the styles are in `dist/beacon.css` (rebuild with `node motorized-shades/build-interior.mjs`). `tracking.test.mjs` checks the order.
- The local preview server (`server.mjs`) does not run the check.

## Tracking

The page carries Beacon's Google Ads tag (`AW-16673765845`). It reports the "SS - Submit Lead Form" conversion there after a confirmed submission. Phone calls to the page's number, (830) 364-4591, are reported to the same account, through the "Call ((830) 364-4591)" action. That number is Beacon's call-tracking number for this landing page only, not the main site's (512) 930-1188. If the displayed number changes, the `phone_conversion_number` in `dist/index.html` must change with it. See [project notes](motorized-shades/README.md#google-ads-tracking) for details.
