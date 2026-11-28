# Deployment

## Local development

Use Node.js 24 (`.nvmrc`) and npm:

```sh
npm ci
npm run dev
```

Open <http://localhost:3000/setup>. No API keys, account, `.env`, model downloads, or database are required. `.env.example` documents this intentionally empty configuration.

## Production container

```sh
docker compose up --detach --build
docker compose ps
```

Compose publishes port 3000 and checks `/api/health`. The multi-stage Dockerfile builds Next.js standalone output and runs the server as a non-root user. Fonts ship through local dependencies.

```sh
curl --fail http://localhost:3000/api/health
docker compose logs --tail=100 web
```

To stop the service:

```sh
docker compose down
```

Browser drafts are stored on the client, not in a container volume. Stopping or replacing a server container does not delete a browser's draft. Changing the origin, browser profile, or device gives a different local storage area.

## Production Node server

```sh
npm ci
npm run build
npm start
```

The default port is 3000; set `PORT` to use another port. `npm start` uses the Next.js production server. The Dockerfile instead runs the generated standalone `server.js`.

## Remote hosting

Use a host that can run the Docker image or a supported Next.js/Node deployment. Terminate HTTPS at the host or a reverse proxy, and preserve all page paths. This repository is not configured as a GitHub Pages static export; it includes a server health route and Next.js routing.

A URL shared with another device opens that device's draft, not the original respondent's record. There is no response database, sign-in, cloud sync, or official submission integration. Submit record confirms the current browser-local record for export.

Browser microphone use requires a secure context: localhost for local development, HTTPS for a remotely hosted demo. Being on the same Wi-Fi does not make a plain HTTP LAN URL a secure context. TTS uses the device/browser voice list; English and Hindi should be tested on the presentation device. Network requirements for recognition depend on the browser's speech provider.

## Check a release

```sh
npm ci
npm test
npm run typecheck
npm run build
```

Then verify setup, the chosen voice sample and actual microphone, manual entry, spelling corrections, three-second spoken previews, review validation, submission/export, refresh, Back/Forward, and a phone-sized view. Automated tests cannot verify that speakers are audible or establish real speech accuracy.

Pages: `/setup`, `/interview/self`, `/interview/assisted`, `/interview/form`, `/demo`, `/review`, `/complete`. `/` redirects to setup; `/interview` restores the saved mode.
