# sadiss-max

A Max/MSP controller for the SADISS server, built with Node for Max.

## Setup

1. In `max/`, run `npm install` once.
2. Copy `config.example.json` to `config.json` and set:
   - `serverUrl`: base HTTP URL of the SADISS server
   - `wsUrl`: WebSocket URL of the SADISS server
   - `email` and `password`: an account that created the performance, or may see it for following
   - `performanceId`: the performance to follow
3. Open `sadiss.maxpat`. The script starts automatically.

`config.json` is gitignored. The script also loads `../shared/serverClock.js`
from this repository, so keep the `max/` folder in the repository layout.

## Using the patch

- `getTracks` reloads the performance and its track list.
- Choose a track from the tracks menu, or send `selectTrack <index>` to the
  `node.script` (index 0 first).
- `startTrack` and `stopTrack` control playback through the server. Only the
  performance's creator can start or stop it.
- The patch mirrors the server's playback state, including changes made in the
  admin interface. The selected and playing track numbers, along with track
  details, status, errors and track time, are shown in the patch and the Max
  console.

## Messages

Into the script: `getTracks`, `selectTrack <index>`, `startTrack`, `stopTrack`.

Out of the script, routed in `sadiss.maxpat`: `status`, `error`, `performance`,
`selected`, `tracklist` (into the `umenu`), `trackdetails`, `playing`, `stopped`,
`tracktime`, `trackstart`, `trackstop`.

`tracktime` is milliseconds on the track timeline, derived from the server clock
and the server's playback snapshot. It is negative during the 2 s chunk lead, so
a local player can wait for 0. The patch also sends it on the `tracktime` send
name for other patches (`receive tracktime`).
