# Party rehearsal and release smoke

Use a new game with dummy names. Never reuse real game codes, profiles, names, or admin credentials. Keep these results separate from GitHub CI, which uses disposable PGlite and does not test real radios, cameras, or TV speakers.

## Before the rehearsal

- Pick the build and note its commit/version. Use an isolated test deployment or local test server. Do not enter fixtures in a Vercel preview until the deployment owner confirms that this exact preview is using its own Neon branch and Preview-scoped values. Record confirmation here or in the release notes, never the values.
- Bring a Storyteller phone, the actual TV browser or streaming stick, and at least six player phones with mixed iOS and Android. Include one small screen. Add dummy browser sessions as needed for 8 to 20 players.
- Use the same Wi-Fi the room will use. Open the game and TV in their own browser sessions. Record the OS and browser versions and whether TV audio is enabled.

| Scenario | Try | Pass condition |
| --- | --- | --- |
| Player radio drop | Go offline for 30 seconds during the night and two minutes during the day. Reconnect. | Connection warning appears; the phone returns to its own card and current phase. |
| Storyteller radio drop | Drop Wi-Fi while selecting a night action, then again before confirming Commit. | Failed changes are visible; after reconnect, the night log reflects what actually saved. A retry does not commit the night twice. |
| TV radio drop | Disconnect it before the announcement, announce from the Storyteller, then restore Wi-Fi. | It catches up within a few polls. It shows no private role or night-action detail. |
| Same-seat reconnect | Close and reopen the same browser, without clearing site data, then open the same game on another network. | The same seat and role return, with no new roster entry. A room code alone cannot restore a seat in a fresh browser. |
| Repeated taps and late submissions | Confirm Commit and Undo twice in succession; tap the same vote twice; close voting before trying again. | No double elimination, lost turn, duplicate tally, or unexplained error. A vote is closed by the Storyteller, not by the day/night label alone. |
| 20-player lobby | Join 20 dummy players, including two joining together. Check filters and pinned controls with the keyboard visible. | All names appear once. The controls remain reachable without overlap or horizontal scroll. |
| TV refresh | Reload in the lobby, at night, before and after the announcement, and after a win. | The latest permitted view returns. No hidden role or pending result flashes. |
| Audio recovery | Reload, switch tabs, or suspend the TV. Reopen and tap the sound prompt if shown. | Sound needs opt-in; the prompt is reachable and the revealed result is still readable with sound off. |
| Full round | Finish a round, then start another. | Existing rules and totals hold; the same seats receive new round state. |
| Small phone | Use Arabic and English, in both themes, on a small phone. | Focus, tap targets, text, reading order and confirmation controls are usable. |

## Results template

```text
Date and time:
Build / preview:
Isolation confirmed by (name, date, no secrets):
Device / OS / browser:
Network and screen size:
Scenario:
Expected:
Actual:
Pass / fail / not run:
Notes and issue link:
```

Stop release sign-off for any unresolved release-blocking finding unless the owner explicitly changes the gate. File confirmed findings with scenario, device, expected and actual behavior, and severity. Do not record an automated stand-in as a device pass.

## Post-release smoke (separate from pre-release rehearsal)

Within about ten minutes of rollout, verify the public version and Arabic default, and open English. If production fixture testing is approved, create a throwaway game, join three dummy devices (including one using QR or code), start a round, open its TV, commit a night and verify the TV keeps the previous roster and no result. Announce, switch to day and start a new round through the normal controls. End the fixture afterward. Record checks performed, timestamp, result and issue follow-ups in the release notes. A failed smoke stops rollout; contact the owner for the rollback decision. With no schema changes, the rollback is to redeploy the previous known-good app deployment.
