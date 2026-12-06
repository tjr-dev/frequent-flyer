Download the file for your computer below, then follow the steps for it. The [README](https://github.com/tjr-dev/frequent-flyer#readme) covers what to do once it's open: a SerpApi key, phone alerts, your weekends and trips.

| Computer | Download |
|---|---|
| Mac with Apple chip (M1 or newer) | `Frequent-Flyer-mac-apple-silicon.zip` |
| Mac with Intel chip | `Frequent-Flyer-mac-intel.zip` |
| Windows 10/11 | `Frequent-Flyer-windows.exe` |
| Linux (x86-64) | `Frequent-Flyer-linux.tar.gz` |

**Mac:** the easiest way is one line in Terminal. It installs the right version in Applications and opens it:

```
curl -fsSL https://raw.githubusercontent.com/tjr-dev/frequent-flyer/main/install.sh | bash
```

Or unzip the download and drag **Frequent Flyer** into Applications. The app isn't notarized by Apple yet, so the first time macOS says it "cannot check it for malicious software". On macOS 14 or earlier, Control-click the app → **Open** → **Open**. On macOS 15 or later, click **Done**, then **System Settings → Privacy & Security → Open Anyway**. This happens only once.

**Windows:** run the `.exe`. If SmartScreen says "Windows protected your PC", click **More info → Run anyway**. This happens only once.

**Linux:** `tar xzf Frequent-Flyer-linux.tar.gz && ./frequent-flyer`

Frequent Flyer opens in its own window; closing the window keeps it checking in the background. Turn on **Settings → App → Start when I log in** so checks keep happening after a restart.
