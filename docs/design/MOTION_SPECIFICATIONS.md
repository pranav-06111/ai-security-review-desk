# Motion and interaction references

## Existing application

[desk.js](../../desk.js) draws 27 Canvas filaments in #ed2c1d. The wave and twist depend on phase and pointer sway. The frame loop waits at least 32ms, caps elapsed time at 65ms and scales it by 0.00068 at rest or 0.0015 during scanning. Sway follows the pointer by 0.12 per update. A moving gradient lights the ribbon during a scan. Pause, reduced motion, visibility, intersection and resize handling remain intact.

[style.css](../../style.css) gives the 3px beam a 1.45s ease-in-out sweep and centers it when paused or reduced. Findings and dialogs reveal over 320ms, marks highlight over 420ms and controls transition over 180ms when motion is allowed.

## Exported code

See the [screen links](SCREEN_INVENTORY.md) for original equations, Canvas paths, event listeners, keyframes and timing functions. The following values come from static inspection. Phase and rotation increments are per frame.

| Family | Desktop | Mobile |
| --- | --- | --- |
| Login | 30 strands, phase +0.0065, scan +0.0022, mouse smoothing 0.08, 1000ms submit delay | 24 strands, phase +0.0065, scan +0.0024, 900ms delay |
| Registration | 28 strands, phase +0.006, scan +0.002, 900ms delay | 22 strands, phase +0.0055, scan +0.0022, 900ms delay |
| Dashboard | Mouse-reactive sculpture, 24 strands, 96 steps, field of view 340, rotation +0.008, 750ms counter and 1000ms chart | 20 strands, 80 steps, field of view 300, rotation +0.008, 700ms counter and 900ms chart |
| Empty dashboard | 14 strands, phase +0.006 | No export |
| New scan | 26 strands, 96 steps, phase +0.006, 1.8s beam, 1100ms simulated scan and 900ms save | 18 strands, 60 steps, phase +0.006 |
| Detailed review | 16 strands, 64 steps, phase +0.006 | 14 strands, 48 steps, phase +0.006 |

Desktop authentication uses a 480ms editorial reveal. Progress strips use a repeating 1.4s horizontal sweep. Focus and hover use transition utilities. Settings toggles dialog visibility. History switches result panels and delete dialogs. Dashboard row tracking uses a 200ms ease-out transform. Reduced-motion branches suppress Canvas loops, resolve counters and disable selected CSS animations. A timer that simulates a request is separate from an animation duration.

## Stitch specification

The original [Motion & Micro-interaction section](stitch/design-system/DESIGN.md) defines a cursor-reactive multi-strand ribbon with 0.008 rad/frame drift, a 1px #EF3824 scanning line and a left-to-right 1px row tracer. Use transform, opacity and stroke-dashoffset for lightweight transitions. Reduced motion should settle immediately.

| Token | Duration | Delay | Easing |
| --- | --- | --- | --- |
| State change and dropdown enter | 200ms | 0ms | cubic-bezier(0.2, 0, 0, 1) |
| Input focus | 220ms | 0ms | cubic-bezier(0.2, 0, 0, 1) |
| Surface enter | 480ms | 0ms | cubic-bezier(0.16, 1, 0.3, 1) |
| Counter up | 750ms | 100ms | cubic-bezier(0.16, 1, 0.3, 1) |
| Chart draw | 1000ms | 150ms | cubic-bezier(0.22, 1, 0.36, 1) |
| Row hover | 200ms | 0ms | ease-out |

## Limits

No standalone motion file, animation recording or universal ribbon geometry was exposed. Screen code varies from the general tokens, including mobile chart timing and authentication phase increments. Retain both sources and resolve conflicts with the owner before implementation. No prototype was executed and the thumbnail provides no motion evidence.
