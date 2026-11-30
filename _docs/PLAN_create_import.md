# Plan: Import tab

Replace the Upload tab. Image, Audio, and Video stay “a model makes this.” The fourth tab is how something that already exists becomes a creation.

Upload is the wrong name. It is one transport. The tab also has to cover a pasted image, an audio file, a Suno link, and a YouTube link. Call it Import.

## Today

Upload is not a model. Fields are a required image and an aspect ratio. The route is `uploadImage`. A mismatch letterboxes: the whole image stays, and the gap is padded. It does not crop.

Import Media was a separate door on the old form. A Suno link, a YouTube link, or an audio file becomes a playable post. The cover comes from the source.

## Shape

The tab is a source switcher, not another generator form. The first choice is the kind of thing. Fields show up only for that kind.

- Picture. File, paste, and an image URL are one control. Then aspect ratio, then framing when the image does not match.
- Audio. The audio-file half of the old Import Media modal. No image crop.
- Link. The Suno and YouTube half. The URL decides which one. Preview, then confirm. No aspect picker.

A picture setup can be saved and reset. A link or an audio file is a one-time import, not a preset.

## Framing

Only on Picture. The person chooses. Fit stays the default so today’s letterbox does not change.

- Fit. Keep the whole image. Pad the gap.
- Fill. Crop to the ratio. The person sets the position, starting from center. No silent center crop.
- Keep. Use the image’s own shape. Later. Ship Fit and Fill first.

## Done

Image, Audio, Video, and Import are the four tabs. Import offers Picture, Audio, and Link, and each one shows only its own fields. A mismatched picture can be fitted or filled before it is published. Suno, YouTube, and an audio file import from this tab the way the old modal did.
