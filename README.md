# Sidewave

Sidewave has an iOS and Android app with broadcaster and admin modes, plus a
browser admin dashboard. Each circle has one admin and any number of
broadcasters within your LiveKit plan and device capacity. The admin receives
live broadcasts. Broadcasters cannot listen to each other or speak back.

## Project layout

```text
mobile/          Expo app and native iOS/Android projects
  app/           App routes
  features/      Admin and broadcaster screens
server/          Express API and browser dashboard
  public/admin/  Browser dashboard files
docs/            Project notes and handoff
```

## Cloud hosting

Sidewave includes a [Render Blueprint](render.yaml) for the Node server and a
1 GB persistent disk for SQLite. See [the cloud setup guide](docs/CLOUD.md).
The Blueprint is a deployment configuration; it does not create a service until
you deploy it in Render.

## Logo assets

The Sidewave mark is in `mobile/assets/sidewave-icon.svg`. On macOS, run
`sh scripts/generate-icons.sh` from the repository root to regenerate the
iOS, Android, and browser assets. This requires Swift and ImageMagick.

## Start the server

Requires Node 24+ and a LiveKit project.

    cd server
    npm ci
    cp -n .env.example .env

Edit `.env` with your LiveKit settings, then run:

    npm start

If you already have a working `.env`, keep it. Open
[the admin dashboard](http://localhost:3000/admin/) on your Mac.
For phones outside your network, the mobile API URL must point to your current
HTTPS tunnel.

## Use the mobile admin dashboard

1. Open Sidewave and choose **Admin dashboard**.
2. Enter a circle name and tap **Create circle**.
3. Tap **Share invite code** and send the code to your broadcasters.
4. Each broadcaster opens Sidewave, chooses **Broadcaster**, enters their name
   and the code, and taps **Go live**. Allow microphone access when asked.
5. On the admin phone, tap **Start listening**. Each connected broadcaster has
   a **Mute** button that silences that stream on the admin phone.

The admin circle is saved on that phone. Removing it from the phone does not
delete the circle on the server. A circle created in the browser is separate
from one created in the mobile app; use the invite code for the dashboard you
intend to listen from.

## Use the browser dashboard

1. Create a circle in the dashboard and copy its invite code.
2. On each broadcaster's phone, open Sidewave. Enter a name and the code, or
   choose **Join another admin circle** if the phone already has a circle.
3. Each broadcaster taps **Go live** and allows microphone access.
4. In the dashboard, click **Start listening**, then **Enable sound** if the
   browser needs permission to play audio.
5. The dashboard shows a level meter for each live broadcast. Use **Mute** on a
   card to silence that stream locally.

The dashboard session is saved in that browser. Creating a new circle gives you
a new invite code. All broadcasters share one LiveKit room, and the dashboard
receives their tracks over one connection. LiveKit plan limits still apply.

## Mobile development

    cd mobile
    npm ci
    cp -n .env.example .env

Set
`EXPO_PUBLIC_API_URL` to the server's current HTTPS address. Rebuild the app
when the address changes. For iOS, install pods in `mobile/ios` with
`pod install`, then open `Sidewave.xcworkspace` in Xcode. Keep the existing
signing and deployment settings. Expo Go does not support the native LiveKit
module.

Android builds may require a local `mobile/android/app/debug.keystore`.
Keystore files are kept outside Git.

If audio is quiet, check the microphone permission on the broadcaster's phone,
the input indicator on its live screen, and the dashboard's level meter.
