
<details>
<summary>Release v-0.1.0</summary>

## Funcional
- **Multi Language** application extended with multi language functions.

## Look and themes
- **Themes:** Auto (follows the system), Midnight, OLED, Aurora (new), Slate Light and Terminal. A sun/moon button in the header switches between light and dark.
- **Accent color:** the Appearance section has accent swatches.
- **Background:** a glass-style interface sits over slowly drifting gradient blobs. You can turn the animation off, and your custom background color and image still work.
- **Icons:** the emoji buttons are now SVG icons, with active, pulsing and muted states.
- **Fonts and animation:** inputs use 16px text on mobile to stop iOS zoom. Animations switch off if the system asks for reduced motion.

## Chat feed
- **Messages:** each message is a bubble with an avatar, name, timestamp and a copy button. New messages spring in.
- **Streaming:** while the assistant is generating, you see typing dots and then a blinking cursor. Auto-scroll only follows if you're already at the bottom. Otherwise a "scroll to latest" button appears.
- **Formatting:** the chat now renders lists, headings, links and code blocks, with a separate copy button on each code block.
- **Empty state:** a floating logo and suggestion chips. Tapping a chip sends it.

## Notifications and controls
- **Toasts:** they stack at the top, slide in and out, are color-coded (info, ok, warn, error) and have a countdown bar. You also get a toast when the connection to the server succeeds or fails.
- **Status pill:** it animates in with a color per state: Listening, Thinking, Speaking or Muted.
- **Composer:** the input is a floating card with the mic, hands-free, mic-mute and voice-mute buttons underneath. The Stop button only appears while something is running. The send button is a gradient circle.
- **Settings:** the drawer slides in over a blurred backdrop and is grouped into cards, with toggle switches and Esc to close.

## Mobile
- The header wraps, and the provider and model selects scroll sideways.
- Spacing is tighter on small screens and respects notches and safe areas.
- The status pill sits just above the composer.

## Bugs fixed along the way
- Hands-free mode with native speech recognition never actually set `continuous`, so it stopped after one phrase.
- The saved background color overrode the light theme, so I changed it to apply only when you pick one.
- The saved context size was compared as a string against numbers, so presets showed as "Custom".
- The "danger" status dot had no style.
- Streaming now also handles lines that start with `data:` (LM Studio).

</details>


