# CloseAI promotional video

56-second Remotion launch film for CloseAI. The master composition is 1920×1080 at 30 fps.

```bash
npm ci
npm run studio
npm run render:preview
npm run render
```

Outputs are written to `out/`.

The supplied audio in `public/audio/` is ready to render. To record new narration,
provide your CosyVoice-compatible `wss://` URL in `CLOSEAI_TTS_ENDPOINT` and its
bearer credential in `CLOSEAI_TTS_TOKEN`. With FFmpeg installed, run `npm run tts` to regenerate the narration clips.
The separate `npm run audio` command creates an optional instrumental track and the repository QR code.
