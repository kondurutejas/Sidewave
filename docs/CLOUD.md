# Host Sidewave on Render

The `render.yaml` Blueprint defines one Node web service and a persistent disk.
The configured region is Singapore. Change `region` before creating the
service if another region is closer to your users.

The service uses Render's 0.5 CPU / 512 MB plan and a 1 GB disk. Check
[Render pricing](https://render.com/pricing) before deploying. The service and
disk are billed separately, and usage and LiveKit charges can also apply.

## Deploy

1. Commit and push the project, including `render.yaml`, to GitHub.
2. In Render, choose **New → Blueprint** and select the Sidewave repository.
3. Review the plan and region. Provide the LiveKit values when Render prompts
   for `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
4. Deploy the Blueprint. Copy the service's HTTPS address after it is live.
5. Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to that address and rebuild the
   mobile app. The browser admin is at `https://YOUR-SERVICE.onrender.com/admin/`.

The cloud service starts with a new database. If you need existing circles and
sessions, arrange a private migration of `server/sidewave.db` to the persistent
disk before switching the app. The database contains member and session data;
keep it out of Git. Create a consistent SQLite backup while the local server
is stopped or using SQLite's backup facility. Do not overwrite an active
cloud database.

After the app points to Render, your Mac and Cloudflare tunnel are no longer
needed for the server. LiveKit Cloud continues to carry the audio.
