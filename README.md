# DFT Central Console

1. Create a public GitHub repository `dft-central`. Upload `index.html`, `sw.js`, `manifest.webmanifest`, `icon.svg` to its root. Settings > Pages > Deploy from a branch > main / root. URL: https://USERNAME.github.io/dft-central/.
2. Copy connect.py to ~/JobMonitor on each Ubuntu. Run:
   cd ~/JobMonitor
   python3 connect.py https://USERNAME.github.io
   systemctl --user restart qe-monitor.service
   Replace USERNAME with your GitHub username. If your service name differs, restart the actual monitor service. The script creates a backup and prints a unique token. Never upload the token, monitor.py, or its backup to GitHub.
3. Open the GitHub Pages URL, choose Kết nối, paste the two tokens, click Lưu và kết nối. The summary is read-only and polls every five seconds. If the URLs are unavailable from your browser, the summary will be unavailable too.
4. By default the original site remains protected against iframe embedding. The PC/TRUONG tabs provide a link to the original site; to embed, run the initial patch with --embed ONLY after ensuring the original website is private/authenticated and you trust all content hosted on the GitHub account's github.io origin. This does not change any POST handler. Original push notifications and service worker behavior inside an iframe are browser-dependent; use the original site for them.
5. To roll back: cp monitor.py.central-backup monitor.py; systemctl --user restart qe-monitor.service. To reapply after replacing monitor.py, archive the old backup first. The script deliberately refuses unrecognized code and repeated patches. PC source has not been tested.
6. Update the central UI by replacing index.html (and relevant assets) in GitHub; bump CACHE in sw.js when changing cached assets. Updates to the local monitor remain independent; reapply the patch if replacing with an unpatched version.

No backend or cloud database. Cached summaries are local to each browser; no polling while the web app is closed. The original monitor has unauthenticated control endpoints; do not expose them publicly. CORS does not provide access control by itself. Tokens protect only the new summary endpoint. This is not a fix for existing public access to the original monitor.
