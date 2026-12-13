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

The Vercel deployment serves the browser-based survey modes without service credentials. To enable the Conversation Interview beta on the same URL, follow the [Conversation Vercel setup](CONVERSATION.md#deploy-on-vercel).

A URL shared with another device opens that device's draft, not the original respondent's record. There is no response database, sign-in, cloud sync, or official submission integration. Submit record confirms the current browser-local record for export.

Browser microphone use requires a secure context: localhost for local development, HTTPS for a remotely hosted demo. Being on the same Wi-Fi does not make a plain HTTP LAN URL a secure context. TTS uses the device/browser voice list; English and Hindi should be tested on the presentation device. Network requirements for recognition depend on the browser's speech provider.

## Troubleshooting

| Symptom                             | What to check                                                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker cannot connect to its daemon | Start Docker Desktop or your Docker engine, then rerun `docker compose up --build`.                                                                                                       |
| Port 3000 is already in use         | Stop the other local server, or change the host mapping to `3001:3000` in Compose and open `http://localhost:3001`.                                                                       |
| The page has not appeared yet       | Wait for the first build to finish. Check `docker compose ps` and `docker compose logs --tail=100 web`. The first build downloads packages and needs internet access.                     |
| Microphone or speech is unavailable | Use localhost or HTTPS, check browser permissions and speech support, or select Form entry. No API key will fix missing browser speech support.                                           |
| Self voice is unavailable for Hindi | Install a Hindi system voice and reload, or choose Assisted voice or Form entry. Device-specific voice setup is in the [technical guide](TECHNICAL_GUIDE.md#input-modes-and-limitations). |
| Submission is blocked               | Complete the missing answers and resolve validation issues shown in review. A partial questionnaire cannot be submitted.                                                                  |

## Before sharing with judges

Open the GitHub repository URL in a signed-out browser and confirm the source is public. Test the [hosted demo](https://janaganana-squadron.vercel.app/) and the Docker command separately: a working hosted URL does not establish that a fresh clone starts successfully.

## Check a release

```sh
npm ci
npm test
npm run typecheck
npm run build
```

Then verify setup, the chosen voice sample and actual microphone, manual entry, spelling corrections, two-second spoken previews, review validation, submission/export, refresh, Back/Forward, and a phone-sized view. Automated tests cannot verify that speakers are audible or establish real speech accuracy.

Pages: `/`, `/setup`, `/interview/self`, `/interview/assisted`, `/interview/form`, `/review`, `/complete`. `/` is the landing page; `/interview` restores the saved mode.
