# Animation editor review, 2026-12-13

Windows host, Docker Compose 5.5.1, Linux amd64 Studio image 5e5e6d656f64,
Chromium 143.0.7499.4 at 1280 × 800. Synthetic input was a 256 × 192
transparent PNG containing eight orange rectangles, SHA-256
`eb75e94dee5bbc805b537a17646e5323c01ce6d8b4e2fb870271b515825441b5`.

The authenticated Studio loaded in Brazilian Portuguese. Hovering the
settings icon showed its localized tooltip. Selecting English changed the
editor and settings dialog, and the choice survived reload.

Opened Animate and selected Run, then the right profile. The main preview
occupied the center of the editor with no animation dialog. A browser
intercept received action=run and direction=E. Rejection sent zero import
requests. Approving the next sheet sent one. The mocked clip displayed
eight thumbnails, playback paused, keyboard focus on Run showed the motion
hint, and switching back restored the sprite editor.

Generation, clip import, and playback data in this browser review used
synthetic responses. API tests separately covered SQLite storage and the
prompt contract. No live generation, motion quality, native export or
touch interaction was reviewed. The prompt cannot guarantee model adherence.

## README captures

Windows, Chromium 143.0.7499.4, 1280 × 800, English, production Vite 8.4.2
build with local FastAPI and an isolated SQLite database. The SHA-256 of
the concatenated synthetic turn and run PNGs was
`6027c1a1a792fbfe04a1a97edf02ad80e4ffa97cf864ef01ca5b8770dcc655d0`.

The screenshots show the front-right robot view and frame five of the
right-facing run at 12 fps. Both used local fixtures. Browser POST requests
were blocked. The images illustrate the controls and do not establish
provider output quality.
