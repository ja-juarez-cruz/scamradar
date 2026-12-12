# ScamRadar

**Check before you pay.** Paste a link, a message or a phone number, or upload a screenshot of an ad. ScamRadar explains in plain words whether it shows the signs of a scam, and what to do next.

*Revisa antes de pagar.* The app speaks Spanish and English, and its first country radar is Mexico.

- **Live app (preview):** https://preview-4pii--scamradar.amplify.app
- **Category:** Daily Life Enhancement, AWS "Amplify Your Ideas" hackathon
- **Built with:** AWS Amplify Gen 3 (hosting, Postgres, sign-in), Amazon Bedrock (Amazon Nova Lite), React, Hono

## The problem

Fake stores on Facebook and Instagram, "your package is held" texts, and calls from a "bank" take money from people every day. The person about to pay rarely has a way to check. Tools that exist are built for security teams: they answer with a raw verdict, in English, and say nothing about local scams such as a deposit at an OXXO convenience store.

## What it does

1. **Paste anything.** A link, a whole message that contains a link, or a phone number. Or switch to the *Screenshot* tab and upload a picture of an ad.
2. **Global checks run on everything.** How old the domain is, whether it exists at all, whether the link is a bare IP address, whether it is on the OpenPhish list, whether it imitates a global brand, whether other people reported it, and what an AI model sees in the message.
3. **Country radars add local knowledge.** The Mexico radar knows Mexican brands and their official sites, risky payment requests (OXXO deposits, transfers to a personal card), verified stores, and CONDUSEF's official lookup for reported phone numbers.
4. **You see why.** A score from 0 to 100 and one line per signal, so the person learns to spot the next scam alone. If the result is a warning, it lists what to do if they already paid, with buttons to call CONDUSEF, the Cyber Police and 088.

The wording is never accusatory: it is guidance, not a verdict on anyone.

### With a free account

Checking links and messages needs no account. Signing up adds:

- **History** of checked links for signed-in people: one entry per link, updated when it is checked again, and a tap checks it again.
- **Community reports** of suspicious sites, and of pages, profiles and Marketplace listings on Facebook, Instagram and TikTok (10 a day per person). Three or more reports raise the score for everyone. A site can be reported once its check raised an alert; a social account always can, since the person reporting it usually already paid.
- **Screenshot checks** (10 a day), because each one calls a vision model.
- **Suggestions** of official sites a radar is missing.

## How it is built

```mermaid
flowchart LR
  B[Browser<br/>React + Vite] -->|/api/check<br/>/api/check-image| S[Hono server<br/>Amplify Gen 3 compute]
  B -->|sign-in, history,<br/>reports, suggestions| P[(Amplify Gen 3 backend<br/>Postgres 17 + RLS<br/>Better Auth)]
  S -->|counts, quotas| P
  S -->|message and image analysis| N[Amazon Bedrock<br/>Nova Lite]
  S -->|domain age| R[RDAP registries + DNS]
  S -->|phishing feed| O[OpenPhish]
```

- **One Amplify Gen 3 app** serves the static site from `dist/` and the API from `/api/*` (`amplify.jsonc`), with `preview` and `production` environments.
- **Backend:** the Amplify Gen 3 managed Postgres holds history, reports, radar proposals, store verification requests and daily quotas. Every table has row level security in its migration (`migrations/`), so a person can only read and delete their own rows. Sign-in is email and password; the address is confirmed with an emailed 6-digit code, and a forgotten password is reset with one too.
- **AI:** a Bedrock integration connects the app to `us.amazon.nova-lite-v1:0` with a least-privilege session policy, and no AWS keys in the code. The server reads messages and screenshots as untrusted input, asks for a structured answer (validated with Zod), and caps tokens, time and calls per day.
- **Engine** (`server/engine/`): each validator returns a risk, a confidence and an explanation. They run in parallel with a timeout, so a slow source never blocks the answer. The score combines them as `100 × (1 − Π(1 − weight × risk × confidence))`, so a clean check never hides a bad one. Results stream to the browser one line per signal.

### Country radars are folders

Everything specific to a country lives in `server/packs/<country>/`: a `manifest.json`, data files (brands, official domains, verified stores, where to report) and validators. Nothing Mexico-specific exists outside `server/packs/mx/`. Adding a country means adding a folder, and anyone can propose one from the app ("Add your country's radar").

```
server/packs/
  global/   always on: domain age, bare IP, OpenPhish, reports, brands, AI
  mx/       Mexico: brands, OXXO and transfer patterns, verified stores, CONDUSEF
```

### Privacy and safety

- The text people paste is never logged; logs record only which validator failed or how long a call took.
- Screenshots are read and discarded, never stored.
- Reports, proposals and store requests count once per account, and an email with a `+alias` cannot add to them (enforced in the row level security policies), so one inbox cannot count many times.
- History keeps the link without its query string or fragment, which can carry personal data.
- The server never connects to the links it checks. The only site it visits is the one a store owner is verifying, and only when the domain points to the public internet.
- Rate limits per person on every check, and daily limits on reports, screenshots and AI calls.

## How the aws-amplify skill was used

The whole app was built with Claude Code and the `aws-amplify` agent skill, using the `aws amplifygen3` CLI. Terminal recordings are in [`docs/evidence/`](docs/evidence/) (play them with [asciinema](https://asciinema.org)):

| Recording | What it shows |
|---|---|
| `01-install-skill.cast` and `aws_amplify_installed.png` | Installing the `aws-amplify` skill |
| `02-local-init.cast` | `aws amplifygen3 local init --type fullstack` |
| `03-local-stack.cast` | The local stack: Postgres, sign-in and mail |
| `04-deploy-preview.cast` | The first `aws amplifygen3 deploy` to `preview` |
| `05-connect-bedrock.cast` | Connecting the Bedrock integration with Nova Lite |

The skill guided the backend decisions: schema changes as new migrations that grant access and enable row level security, the publishable key as the only key in the browser, and Bedrock through an integration instead of stored credentials.

## Run it locally

Requirements: Node.js 24, Docker, and the AWS CLI with `aws amplifygen3`.

```bash
npm ci
aws amplifygen3 local run    # starts Postgres, sign-in and the dev server, and applies migrations
```

Other commands:

```bash
npm test          # unit tests, with the network mocked
npm run lint
npm run build     # type-checks, then builds the site and the server
```

AI checks need the Bedrock integration (`BEDROCK_MODEL_ID`, `BEDROCK_REGION`); without it, they report as unavailable and the other checks still run.

## Deploy

```bash
aws amplifygen3 deploy --env preview
```

## Contributing

- **Propose a country radar:** open the app, go to *Radars → Add your country's radar*, or open an issue here.
- **Verify an online store:** *Verify your online store* in the app. A signed-in owner gets a code from the database, publishes it in a DNS record or a file, and checks it from the app; the server confirms the code, HTTPS and the phishing list, then the maintainer approves it with `npm run verify-store -- review`.

## License

Not decided yet.
