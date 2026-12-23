# Sidewave PRD: proposed changes for v1.1
- R2: presence refreshes about every 3 s. An abandoned broadcast is hidden at once and removed after 30 s (cleanup runs when a circle member refreshes).
- R4: the admin dashboard listens to all broadcasters in a circle. Broadcasters
  cannot listen to one another or speak back.
- R9 (new): invite codes are random; circle data requires a session token.
- R10 (new): a member can leave a circle and free the slot. Not built yet.
- Success target (proposed, unmeasured): first audio within 2 s of tapping Listen on good Wi-Fi.
- Before public release: HTTPS, rate limits on joining, block/remove member, privacy notice.
