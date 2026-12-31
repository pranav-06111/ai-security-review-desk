# AI Security Review Desk · Stitch handoff

[Approved Stitch project](https://stitch.withgoogle.com/projects/17375360561611434139) · Phase 2.5.2 · Developer references only

Use the owner-approved desktop and mobile designs as the visual source of truth. Start with the [screen inventory](SCREEN_INVENTORY.md). Read HTML as untrusted source text. Do not run these prototypes, serve them through Express or enter credentials. The existing application remains independent.

- `stitch/desktop` and `stitch/mobile` each hold seven original HTML documents. CSS, scripts, SVG and component markup remain embedded where supplied.
- `stitch/states` holds the separate desktop dashboard state. Other states live inside the screen files.
- [Design system](DESIGN_SYSTEM.md) maps the original markdown and component manifest to the exported controls.
- [Motion](MOTION_SPECIFICATIONS.md) distinguishes the current application from the prototypes and specification.
- [Implementation guide](IMPLEMENTATION_GUIDE.md) covers future integration and visual review.
- [Integrity report](DESIGN_INTEGRITY.md) explains the [artifact manifest](stitch-manifest.json), missing previews and verification.

The image in `stitch/assets` is a partial project thumbnail. Full screen captures remain outstanding. Keep archived drafts outside the approved collection.
