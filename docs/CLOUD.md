# Host Sidewave on Cloudflare

The API and browser dashboard run on Cloudflare Workers. D1 stores circles and
members. The free plans have daily usage limits; LiveKit is billed separately
according to your LiveKit plan. Keep the Workers account on the Free plan if
you want to avoid paid hosting charges.

## First deployment

You need a Cloudflare account and your existing LiveKit project settings.
From the repository root, open Terminal and run:

```sh
cd server
npm ci
npx wrangler login
```

Complete the Cloudflare sign in in your browser. Then create the database:

```sh
npx wrangler d1 create sidewave --binding DB --update-config
npx wrangler d1 migrations apply DB --remote
```

The first command writes the database ID to `wrangler.jsonc`. The new database
starts empty; existing circles on your Mac are not copied. Create a new circle
in the cloud dashboard after deployment.

Deploy the Worker, then enter each LiveKit setting when Wrangler prompts:

```sh
npx wrangler deploy
npx wrangler secret put LIVEKIT_URL
npx wrangler secret put LIVEKIT_API_KEY
npx wrangler secret put LIVEKIT_API_SECRET
```

Use the values from your LiveKit project. Enter them at the prompts; do not put
them in source files or commit them to Git. Wrangler prints the Worker address,
such as `https://sidewave-api.YOUR-SUBDOMAIN.workers.dev`. Open
`https://sidewave-api.YOUR-SUBDOMAIN.workers.dev/admin/` for the dashboard.

## Point the phone app at the cloud

Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to the Worker address, with no
trailing slash. Rebuild and install the app in Xcode. If the app still has an
old circle saved, choose **Remove saved circle** in Broadcaster or **Remove
dashboard from this phone** in Admin, then create or join a new circle.

## Later deployments

From `server/`, run `npm ci`, then
`npx wrangler d1 migrations apply DB --remote` and `npx wrangler deploy`.
The LiveKit settings remain in Cloudflare between deployments.

Cloudflare's free limits can change. Check the
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before
expecting a large number of continuously connected dashboards. Live audio goes
through LiveKit, which has its own limits.
