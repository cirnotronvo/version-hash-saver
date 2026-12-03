# version-hash-saver

Tracks Roblox's official Windows and macOS player/studio version endpoints hourly. Saves current versions and upload hashes, with observed changes in `history/`.

Run `node versions.js` with Node.js 24+. No packages or API keys. History starts when this tracker first observes a version; it cannot recover versions Roblox no longer serves.
