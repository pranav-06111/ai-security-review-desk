# Screen inventory

The owner approved the existing organized set. Each numbered family has one non-archive design per device. The document titles for 01–03 explicitly say “Refined”. Family 03 is the personal dashboard, labeled “Security Dashboard” in the approved set. No timestamp ranking was used.

Open links in a source viewer only. Dimensions are Stitch canvas sizes in pixels. The [manifest](stitch-manifest.json) records original names, node IDs, HTML titles and dependencies.

| Screen | Desktop | Mobile | Classification |
| --- | --- | --- | --- |
| 03b. Security Dashboard (Empty State) | [1280 × 1024](stitch/states/03b-dashboard-empty-desktop/code.html) | No separate export | approved alternate |
| 01. Login | [1280 × 1024](stitch/desktop/01-login/code.html) | [390 × 884](stitch/mobile/01-login/code.html) | approved refined |
| 02. Registration | [1280 × 1025](stitch/desktop/02-registration/code.html) | [390 × 1076](stitch/mobile/02-registration/code.html) | approved refined |
| 03. Security Dashboard | [1280 × 1687](stitch/desktop/03-dashboard/code.html) | [390 × 1426](stitch/mobile/03-dashboard/code.html) | approved refined |
| 04. Account Settings | [1280 × 1024](stitch/desktop/04-account-settings/code.html) | [390 × 973](stitch/mobile/04-account-settings/code.html) | approved |
| 05. New Security Scan | [1280 × 1027](stitch/desktop/05-new-scan/code.html) | [390 × 1357](stitch/mobile/05-new-scan/code.html) | approved |
| 06. Review History | [1280 × 1024](stitch/desktop/06-review-history/code.html) | [390 × 884](stitch/mobile/06-review-history/code.html) | approved |
| 07. Detailed Security Review | [1280 × 1024](stitch/desktop/07-detailed-review/code.html) | [390 × 1077](stitch/mobile/07-detailed-review/code.html) | approved |

## Supporting states inside the exports

These observations come from markup and handlers. Runtime behavior was not tested.

| Family | Both devices | Differences and limits |
| --- | --- | --- |
| 01 Login | Email and password validation, visibility toggle, loading preview, progress and success | Field errors are present. No distinct backend invalid-credentials response was identified. |
| 02 Registration | Validation, password feedback and confirmation, pending and accepted states | Desktop hides the form on acceptance. Mobile reveals a success message. |
| 03 Dashboard | Account dropdown, recent reviews and chart controls | Desktop includes a session-expired banner toggle. Mobile has a navigation drawer. |
| 03b Empty dashboard | Desktop only | State tabs select empty, loading, failed and expired panels. |
| 04 Settings | Logout and logout from all devices confirmation dialogs | Separate triggers and dialogs for each action. |
| 05 New scan | Empty editor, scanning, findings, no findings, encrypted save success, save failure and preview | Desktop includes save progress and retry. Mobile exposes state selectors. Save feedback is simulated. |
| 06 History | Populated list, empty history, no search results and delete confirmation | Desktop includes filtering logic. Mobile includes preview switches for list states. |
| 07 Detail | Findings workspace, confirm, dismiss, undo, counts and delete confirmation | Desktop switches between completed, loading, processing and failed. Mobile exposes the review workspace without that four-state switch. |

## Archived IDs

Excluded from the approved folders. The archive is identified by the original canvas labels.

- [Archive] 01. Login — Desktop · `node_3150150967206784146`
- [Archive] 02. Registration — Desktop · `node_12276903159227998039`
- [Archive] 03. Personal Security Dashboard — Desktop · `node_9287388009215414031`
- [Archive] 01. Login — Mobile · `node_2292259401073359673`
- [Archive] 02. Registration — Mobile · `node_15602357187840467832`
- [Archive] 03. Personal Security Dashboard — Mobile · `node_15978413821388226522`

Stitch listed 21 design nodes and one design system instance. No independent uploaded reference image, prototype or motion document appeared in the canvas inventory.
