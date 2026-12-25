<p align="center">
  <img src="public/morrow-icon.png" alt="Morrow icon" width="96" height="96" />
</p>

<h1 align="center">Morrow</h1>

<p align="center">
  An offline-first, privacy-respecting personal goal-setting and planning desktop journal for Windows.
</p>

---

Morrow helps turn big yearly ambitions and New Year's resolutions into calm, achievable everyday actions. Instead of feeling like a crowded corporate project tracker, Morrow feels like a personal notepad and pinboard on your desk—everything stays locally on your device in SQLite with zero accounts, zero cloud sync, and zero tracking.

## How Planning Flows

- **Yearly Pinboard (Categories)** — Group big ambitions by life area (*Career*, *Health*, *Finance*, *Personal*, etc.) and write resolutions directly on thick off-white paper cards.
- **Monthly Objectives** — Click any category card to open its 12-month board and jot down what matters each month.
- **Unified Week Board (`This Week`)** — Plan your weekly priorities alongside every day of the week in one shared space, with optional subtle category tags.
- **Daily Notepad (`Today`)** — One calm paper sheet for today's tasks. Click to cross off with pen strikethrough, reschedule gently, or jot down new steps directly on the paper.
- **Weekly & Monthly Wrapped** — Cozy scrapbook-style progress summaries and reflections without corporate charts.

## Highlights

- **100% Offline-First & Private**: All categories, goals, reflections, and settings live locally in SQLite. Export or restore a portable JSON backup anytime.
- **Customizable Journal Aesthetic**: Choose from 8 background templates (*Gingham*, *Floral Botanical*, *Blueprint Grid*, *Dark Slate Desk*, *Warm Wood*, *Dot Grid*, *Lined*, *Warm Linen*), custom palette colors, and locally bundled handwriting or clean sans fonts.
- **Desktop Wallpaper & Gentle Local Reminders**: Turn your yearly resolutions board into your Windows desktop wallpaper, and receive offline Windows notifications with a snapshot card of today's tasks or this week's goals.
- **Optional Writing Autocomplete**: Off by default. Optionally enable inline `Tab` ghost-text suggestions using local [Ollama](https://ollama.com/) or your own API key (stored in Windows Credential Manager and never sent without explicit consent).
- **Privacy-First Updates**: Checks GitHub Releases only when you ask (or if you opt in).

## Tech Stack

- **Desktop & Backend**: [Tauri 2](https://v2.tauri.app/) + Rust + SQLite (`rusqlite` bundled)
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4
- **Package Manager**: `pnpm`

## Running Locally (Windows)

### Prerequisites

- Node.js (v20+) and `pnpm`
- Rust toolchain (`stable-x86_64-pc-windows-msvc`) via `rustup`
- Visual Studio C++ Build Tools (MSVC + Windows 10/11 SDK)
- Microsoft Edge WebView2 Runtime (built into Windows 10/11)

### Commands

```powershell
# Install frontend dependencies
pnpm install

# Launch Morrow in development mode
pnpm tauri dev

# Type-check and build the frontend
pnpm build

# Run unit tests
node --test tests/calendar.test.ts
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features

# Build the Windows desktop installer
pnpm tauri build
```
