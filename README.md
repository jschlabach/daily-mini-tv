# Daily Mini for Android TV

Play the [Crosshare](https://crosshare.org) daily mini crossword on your TV, from the couch, with just the remote.
Say the answer and it goes into the grid.

![A sample puzzle in the app](docs/screenshot.png)

This is an unofficial fan project. It is not made by or connected to Crosshare. Please support them:
Crosshare is free and ad-free, and the puzzles belong to the people who make them.

## Install

1. Download `daily-mini-tv.apk` from [Releases](../../releases).
2. Put it on your Android TV or Google TV device, for example with `adb install daily-mini-tv.apk`.
3. Open **Daily Mini**. The first time you speak an answer, allow the microphone.

Needs Android 8 or newer with Android System WebView. Tested on a Chromecast with Google TV (4K, Android 14).

## Remote

| Button | What it does |
|---|---|
| Arrows | Move around the grid |
| OK | Speak the answer |
| Hold OK | Type with the on-screen keyboard |
| Back | Menu: undo, erase, check or reveal a word, previous day, other days, exit |
| Rewind / Fast forward | Previous / next clue, if your remote has them |

**Previous day** opens the newest mini you have not finished from before the one on screen. It is also on the screen you
see when you solve a puzzle. In **Other days**, finished minis have a ✓.

## Type from your phone with Home Assistant (optional)

With the [Android TV Remote](https://www.home-assistant.io/integrations/androidtv_remote/) integration, make a text
helper called `input_text.tv_typing`, put it on a dashboard, and add this automation. Use your own remote entity.

```yaml
alias: Send typed text to the TV
mode: queued
triggers:
  - trigger: state
    entity_id: input_text.tv_typing
conditions:
  - condition: template
    value_template: >
      {{ trigger.to_state is not none and trigger.from_state is not none
         and trigger.from_state.state != 'unavailable'
         and trigger.to_state.state | trim not in ['', 'unavailable', 'unknown'] }}
actions:
  - action: remote.send_command
    target:
      entity_id: remote.living_room_tv
    data:
      command: "text:{{ trigger.to_state.state | trim }}"
  - action: input_text.set_value
    target:
      entity_id: input_text.tv_typing
    data:
      value: ""
```

## How it works

The app is a small WebView that opens the real crosshare.org page. `assets/tv.js` reads the grid and clues from that
page, draws them large, and passes your input back as ordinary key presses and clicks. Crosshare still runs the
puzzle, the timer and the saved progress. The app does not save puzzles to a file or send them anywhere, and it has no
server and no tracking of its own.

When you press OK to speak, the speech service on your TV (usually Google's) turns your voice into text. The app puts
that text into the page to fill the grid. It does not record or save audio.

If Crosshare changes its page, the app may need an update.

## Build

Windows, with the Android SDK (build tools and a platform) and JDK 17:

```powershell
.\build.ps1 -Jdk "C:\path\to\jdk-17"
```

The result is `build\dailymini.apk`. To see the TV layout without a TV, open `docs/sample.html` in a browser from a
local web server (`python3 -m http.server`, then `/docs/sample.html`).

## License

[MIT](LICENSE) for this app's code. Crosshare and its puzzles are not covered by it.
