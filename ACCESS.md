# KDP Book Studio — access on all your devices

## URLs
- This Mac (browser file or server): http://localhost:8093/
- Other devices on your Tailscale tailnet (iPhone is already on it):
  - http://100.110.49.126:8094/
  - http://deans-mac-mini-apphub.tail3e934d.ts.net:8094/
- App Hub (localhost:8080) → "KDP Book Studio" entry

## How it stays up
- Server: server.cjs on 127.0.0.1:8093, launchd agent com.dean.kdp-book-studio (RunAtLoad + KeepAlive — survives reboot, auto-restarts if killed; proven by kill test).
- Sharing: Tailscale Serve (TCP 8094 → 127.0.0.1:8093), tailnet-only, using your existing ~/.tailscale-apphub daemon.
- Sync: projects save to data/projects.json on this Mac and sync between devices when opened via the served URL. API keys/settings stay per-device (never synced).

## On your iPhone
1. Open the Tailscale app and make sure it says Connected.
2. Safari → http://100.110.49.126:8094/
3. Share → Add to Home Screen for an app icon.

Note: opening the tailnet IP from the Mac mini itself returns 000 because your tailscaled runs in userspace-networking mode; other devices connect through the daemon normally (same as App Hub on 8080).

## Vercel (public, static)
- https://kdp-book-studio-app.vercel.app — GitHub: Dean0-bot/kdp-book-studio. Note: the Vercel copy has no sync server; projects saved there stay in that browser. Use the Tailscale URL above for cross-device sync.
