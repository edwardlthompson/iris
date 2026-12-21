# Free / Open-Source Windows Code Signing Evaluation (`#157`, `D-007`, `BL-8`)

Iris's Android APK is already signed. Windows desktop installers (`Iris-1.4.0-windows-x64-setup.exe`) currently ship unsigned because commercial Authenticode certs cost \$100–\$400/yr.

## Recommended Free OSS Options

| Program | Cost | Eligibility | Notes |
|---|---|---|---|
| **SignPath Foundation** | **Free** | Public OSI-licensed (MIT) repos, reproducible CI builds from GitHub Actions | Best fit for Iris. Requires a public GitHub Actions workflow producing the unsigned NSIS artifact, a signed-artifact approval policy, and a short application citing the MIT license and maintainer identity. |
| **Certum Open Source Code Signing** | Low (~€29/yr cloud HSM) | Open-source developers | Backup if SignPath application is delayed; requires identity verification. |
| **Azure Trusted Signing** | ~\$10/mo | Verified US/CA/EU orgs or individuals (eligibility varies) | Fast cloud signing from GitHub Actions via `azure/trusted-signing-action`. |

## SignPath Onboarding Checklist (when owner applies)
1. Apply at `https://signpath.org/` referencing `edwardlthompson/iris` (MIT license).
2. Add a SignPath signing policy (`release-signing`) in GitHub Actions triggered only on tagged `v*` releases from `main`.
3. Store `SIGNPATH_API_TOKEN` in GitHub Actions Secrets (never commit or paste in chat).
4. Add `signpath/github-action-submit-signing-request` after building the NSIS `.exe` in `.github/workflows/release.yml`.
5. Keep macOS notarization parked per `BL-6` until macOS hardware is used.
