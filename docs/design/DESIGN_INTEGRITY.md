# Preservation and verification

The [manifest](stitch-manifest.json) identifies the project and its update time. Join screens to artifacts by path. File paths are relative to this directory. Archived nodes retain their IDs only in the inventory and manifest. Classification follows owner approval, archive labels and refined document titles.

## Preservation baseline

Stitch supplied 15 HTML strings, a design system manifest string and matching design markdown, plus a base64 project thumbnail. The 18 artifacts total 623,330 bytes. Text was encoded as UTF-8 without formatting or added newlines. The PNG was decoded without image processing. Scoped attributes disable Git text conversion for source files.

Local files were compared to those MCP payloads and hashed with SHA-256. Stitch supplied no remote checksums. These hashes establish a local baseline only. The inventory and this report are authored documentation outside that baseline.

Run this read-only check from the repository root in PowerShell.

```powershell
$manifest = Get-Content -Raw -Encoding UTF8 docs/design/stitch-manifest.json | ConvertFrom-Json
foreach ($entry in $manifest.artifacts) {
    $file = Get-Item -LiteralPath (Join-Path docs/design $entry.path) -ErrorAction Stop
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    if (!$file.Length -or $file.Length -ne $entry.bytes -or $hash -ne $entry.sha256) {
        throw $entry.path
    }
}
```

## Availability and publication review

- Both screen listing and individual retrieval returned empty screenshot objects for all 15 approved nodes. The [780 × 1386 project thumbnail](stitch/assets/project-thumbnail.png) shows part of mobile New Security Scan. Full screen PNGs and uploaded originals remain unavailable. No replacement render was created.
- CSS, Tailwind configuration, JavaScript and 17 inline SVG elements remain in the HTML. No separate linked source bundles were provided. Component variants are embedded in the original design manifest. The source attribute for the original Tailwind config is provenance. Relative prototype links still use the original export paths and may not resolve here.
- All screens reference the Tailwind CDN with forms and container queries and Google Fonts for three type families and Material Symbols. External scripts and font files were not fetched or redistributed. References in the manifest preserve original HTML entity encoding.
- Static inspection found prototype event handlers, Canvas animation, generated markup and sample account and scan data. The example contact details and demo credential match the prototype context. No live credentials, private configuration, signed URLs or tracking integrations were identified. No imported scripts were executed. Treat the sources as untrusted, including CDN references and simulated form behavior.
