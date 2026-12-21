<p align="center"><img src="assets/logo.png" width="112" height="112" alt="SrvTab logo"></p>

<h1 align="center">SrvTab (Firefox MV3)</h1>

<p align="center"><b>A calm, TV-style Firefox new tab page with a clock behind the mountains, dynamic time-of-day themes, site usage timer, and a hydration companion.</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/Firefox-Manifest%20V3-FF7139?logo=firefox&logoColor=white" alt="Firefox Manifest V3">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/PRs-welcome-ff7aa8" alt="Pull requests welcome">
</p>

<p align="center"><img src="assets/screenshot.jpg" width="820" alt="SrvTab: a large clock sitting behind rolling hills at dusk, with a search bar and a dock of apps below"></p>

<p align="center"><b>Set up in Firefox (Temporary Add-on):</b></p>

<p align="center">
  1. Open <code>about:debugging#/runtime/this-firefox</code> in Firefox<br>
  2. Click <b>Load Temporary Add-on…</b><br>
  3. Select <code>manifest.json</code> inside this folder<br>
  4. Open a new tab, choose <b>Keep Changes</b> if Firefox asks, and click <b>Allow site access</b> when prompted
</p>

<p align="center"><sub>Permanent install &amp; troubleshooting: <a href="#install-in-firefox">Install in Firefox</a></sub></p>

---

## Why SrvTab

SrvTab is a Firefox Manifest V3 port and extension of [BetterTab](https://github.com/rahul-codes-insta/better-tab), designed to keep your new tab calm, private, and fast while adding Firefox theme syncing, site time tracking, YouTube & custom OTT Keep watching support, and an animated hydration companion.

A few ideas guide every decision:

- **Calm first.** The page feels like looking out of a window, not at a crowded dashboard.
- **Yours, not ours.** Your apps, wallpapers, widgets, and layout — with Chill and Work modes.
- **Private by default.** No backend, no telemetry (`data_collection_permissions: ["none"]`), and no tracking. Settings, notes, site timer stats, and wallpapers stay locally in your browser.
- **Fast and light.** Plain HTML, CSS, and ES modules with no framework or build step.

## Features

**The home screen**
- A large clock that sits behind hills, trees and mountains, with a date above it
- Four built-in wallpapers (Dusk, Glen, Mist and Mountains), each with its own clock position and fade
- Dynamic wallpaper & time-of-day phases (Morning, Afternoon, Evening, Night) that adapt scene lighting, optional scene switching, and Firefox's live browser theme (`theme` API)
- Clock colours picked from your wallpaper, plus Default, Dark and a colour picker of your own
- Clock size, weight, fade and position, wallpaper blur, small clock in the top bar, 12/24-hour time
- Text turns dark automatically on light wallpapers so it stays readable
- Night mode that dims everything for late evenings

**3D Wallpaper Engine**
- Turn any photo into a wallpaper with the clock behind the subject
- Uses an on-device depth model (an optional ~27 MB download); your photo never leaves your computer
- Fine-tune the depth, edge softness and clock height, or paint the cut-out by hand

**Apps and search**
- An auto-scaling dock of your own apps that shrinks icons smoothly as you add more, like macOS
- Bar or Drawer style, drag to reorder, keyboard navigation
- One search box for your apps and the web, with Google, Claude, ChatGPT, Perplexity and more
- Start typing anywhere on the page to search

**Modes**
- Chill and Work (and more), each with its own apps, wallpaper and clock
- Optional fully separate setups per mode

**Widgets**
- To-do, Notes, Sticky note, Pomodoro, World clock, Weather, Calendar, Events, App folder
- **Site timer:** tracks active website usage across 1 day, 7 days, and 30 days locally
- **Water & buddy:** tracks daily glasses and 7-day hydration streak alongside the animated walking companion
- Gmail accounts: every Gmail account signed in on your browser, one click to each inbox
- App folders that grow with your apps, or stay a compact square with the rest one click away
- GitHub contributions, GitLab, Jira and Pinterest
- Snap to a grid or move freely; several sizes; each has its own small settings menu

**Hydration buddy**
- Animated sprite-sheet companion that walks onto active websites (or New Tab) at configurable intervals to remind you to drink water
- Choose built-in characters or upload your own custom PNG/GIF/WebP/SVG companion and adjust size

**Notes**
- A built-in notes app that opens over the page, with starred notes pinned to the top

**Keep watching & Ambient light**
- Live **Ambient light** glow around playing videos on YouTube and any HTML5 video platform, with adjustable intensity, spread, saturation, and optional Cinema dim
- Pick up where you left off on YouTube, Prime Video, Netflix, JioHotstar, or any custom streaming site you add in Settings
- Only what you watch in this browser, saved only on this computer

## Install in Firefox

### Option 1: Load Temporary Add-on (Standard Firefox)

1. Open `about:debugging#/runtime/this-firefox` in the address bar.
2. Click **Load Temporary Add-on…** and select `manifest.json` inside this folder.
3. Open a new tab (`Ctrl+T` / `Cmd+T`). If Firefox asks whether to keep the new tab override, choose **Keep Changes**.
4. When SrvTab asks to **Allow site access** (or in `about:addons` → SrvTab → **Permissions and data**), grant website access so SrvTab can fetch app icons, show Gmail accounts, track Keep watching, and show the hydration companion on websites.

> Note: Standard Firefox removes temporary add-ons when the browser restarts. For permanent installation on release Firefox, sign the packaged `.xpi` via Mozilla Add-ons (AMO) and install from `about:addons` → **Install Add-on From File…**.

### Option 2: Permanent Install (Signed `.xpi` / Developer Edition)

1. Package the folder as a `.zip` / `.xpi` (with `manifest.json` at the root) and sign via AMO, or use Firefox Developer Edition / Nightly.
2. Open `about:addons` in Firefox → gear icon → **Install Add-on From File…** and select the `.xpi`.
3. In **Extensions → SrvTab → Permissions and data**, ensure **Access your data for all websites** is enabled.

## Getting started

- **Add an app:** press **+** in the dock and paste a link. The name and icon fill in by themselves.
- **Edit an app:** right-click it to rename, change its icon, move it to another mode or remove it. Drag to reorder.
- **Switch modes:** use the Chill / Work pills in the top-left corner.
- **Add a widget:** press **+**, open the Widgets tab and pick one. Right-click a widget, or use its gear, for its settings.
- **Change the wallpaper:** open **Settings → Wallpaper**.
- **Change the clock:** open **Settings → Clock** for its position, size and 12/24-hour time. Turn on **Advanced settings** for colour, fade, weight and more.
- **Make your own 3D wallpaper:** **Settings → Wallpaper → 3D Wallpaper Engine → Download**, then **Open**.

### Keyboard shortcuts

| Key | What it does |
| --- | --- |
| `/` or just start typing | Search |
| `Enter` | Open the top match |
| `Shift` + `Enter` | Search the web |
| `←` `→` | Move between apps in the dock |
| `↑` | Open the app drawer (Drawer style) |
| `Esc` | Close the drawer, a menu or Notes |
| `⌘/Ctrl` + `N` | New note (in Notes) |
| `⌘/Ctrl` + `D` | Star the note (in Notes) |

## Privacy

SrvTab has no backend. It doesn't collect analytics, doesn't use cookies and doesn't send your data anywhere (`data_collection_permissions: ["none"]`).

- **Settings, apps, notes, site timer history, widgets and wallpapers** are stored locally in your browser (`chrome.storage` and IndexedDB).
- **Keep watching** reads only the title, episode, poster and progress from supported streaming video players and saves them on this computer. Turning it off deletes what was saved.
- **Gmail accounts** reads Gmail's own inbox feed (`mail.google.com/mail/u/0/feed/atom`, `/u/1`, …) with your browser's existing Gmail sign-in, to learn which email is at each index. Nothing else is used, and the list is kept on this computer and excluded from backups.
- **Network requests** are made only for features you actively use: app icons, weather from [Open-Meteo](https://open-meteo.com/), the optional depth model from Hugging Face when you choose to download it, and the third-party services you connect in widgets (Google Calendar, GitHub, GitLab, Jira, Pinterest).

### Why it asks for these permissions

| Permission | Why |
| --- | --- |
| `storage`, `unlimitedStorage` | Save your settings, site timer data, notes and wallpapers locally |
| `tabs`, `alarms` | Track active site timer duration and schedule water reminder/theme checks |
| `scripting` | Inject the hydration companion and custom Keep watching trackers on websites |
| `theme` | Update Firefox's browser theme with time-of-day phases |
| `geolocation` | Local weather, only if you allow it (you can type a city instead) |
| `identity` | Sign in to Pinterest for the Pinterest widget |
| `declarativeNetRequestWithHostAccess` | Read Gmail account slots without triggering Basic auth popups |
| Access to all sites (`<all_urls>`) | Fetch app favicons, run Keep watching trackers, and display the hydration companion on websites |

## Project structure

```
srvtab-firefox/
├── manifest.json             Firefox extension manifest (MV3)
├── newtab.html               The new tab page
├── styles.css                All styles for the new tab and widgets
├── engine.html/.css          The 3D Wallpaper Engine page
├── js/
│   ├── app.js                Boot, settings, dock, wallpapers, clock, modes
│   ├── background.js         Background event script (site timer, theme, injection)
│   ├── companion-overlay.js  Hydration buddy overlay across tabs/websites
│   ├── dom-safe.js           Safe DOM helpers (no innerHTML assignments)
│   ├── screentime-widget.js  Site usage timer widget
│   ├── water-widget.js       Hydration tracker widget
│   ├── widgets*.js           The widget layer and built-in widgets
│   ├── notes.js              The Notes app
│   ├── search.js             Search bar and engines
│   ├── engine.js             3D Wallpaper Engine (depth model + cut-out)
│   ├── palette.js            Clock colours picked from a picture
│   ├── watch-*.js            Keep watching content scripts
│   └── ...                   Storage, weather, motion, dialogs and helpers
├── assets/                   Icons, fonts, buddy sprite sheets, built-in wallpapers
└── vendor/ort/               ONNX Runtime Web (runs the depth model)
```

There's no build step. Edit a file, reload in `about:debugging`, and open a new tab.

## Contributing

1. **Fork** this repository and clone your fork.
2. **Load it in Firefox** via `about:debugging` → *Load Temporary Add-on…* (see [Install in Firefox](#install-in-firefox)).
3. **Create a branch:** `git checkout -b my-change`
4. **Make your change**, then reload the extension and check it in a new tab.
5. **Open a pull request** describing what you changed and why. Screenshots or a short clip help a lot for anything visual.

## Acknowledgements

- Upstream base: [BetterTab](https://github.com/rahul-codes-insta/better-tab) by [Rahul Codes](https://github.com/rahul-codes-insta) (MIT License)
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) runs the depth model in the browser
- [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache-2.0) powers the 3D Wallpaper Engine
- [Open-Meteo](https://open-meteo.com/) for free weather data
- [Oswald](https://fonts.google.com/specimen/Oswald) and [Inter](https://rsms.me/inter/) fonts (SIL Open Font License)

## License

Released under the [MIT License](LICENSE). You're free to use, change and share it with attribution.
