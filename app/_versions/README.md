# Atlas release picker

The live app reads its version from package.json. Saved versions are signed-in UI snapshots with their original client calculations. They share the current auth provider, account hooks, repositories, server routes and global CSS. The picker replaces the historic badge so every release has an exit. Releases that only changed sign-in or badge styling can therefore look alike. Early V2 uses the last main commit before numbered 2.1 releases. V1 uses the original v1.0 tag and separate per-user local storage. Archived Standby drafts and timers use a separate per-release namespace.

## Publishing a new version

1. From a full checkout of main, bump the package and lockfile versions. Run `python scripts/archive-versions.py` from the root before committing. It reads Git history locally. Deployments do not need Git or Python.
2. Review the generated manifest and source diff. The generator reuses identical components, so a later release can import a file in an earlier directory. It lists all releases in the current major plus the latest release in each earlier major. When a new major starts, update version-specific text and the historical regression fixtures for the new list.
3. Update the release descriptions in VersionButton.tsx. Check new imports and storage keys for isolation. Run TypeScript, build and the desktop progress test using the isolated mock server. Commit the generated modules with the version bump.

Tests use mock data. Opening a V2 release on the live site uses normal account data, including cloud writes. The version URL survives a refresh. The root URL always opens the latest release.
