# Source release

The release is a ZIP of the verified Git commit on feature/wm1-project2-backend. The accompanying manifest records the exact commit and SHA-256. The archive includes the backend, specification, lockfile, seed generators, assets, tests and documentation. Git metadata, dependencies, runtime data, secrets and temporary files are excluded.

To rebuild the ZIP at the repository root in PowerShell, create the output directory and archive the current commit.

```powershell
New-Item -ItemType Directory -Force release | Out-Null
git archive --format=zip --prefix=wm1-project2-backend/ --output=release/wm1-project2-backend.zip HEAD
Get-FileHash release/wm1-project2-backend.zip -Algorithm SHA256
```

Extract into a fresh directory and run npm ci, npm test, and node scripts/smoke.mjs from the extracted project. See README.md for scenario configuration and docs/test-report.md for verification results.
