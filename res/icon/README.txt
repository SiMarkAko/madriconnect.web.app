Generated Android launcher icons live in `android/`.

Source: `www/img/splash-icon.png`

Files:
- `android/ldpi.png`, `mdpi.png`, `hdpi.png`, `xhdpi.png`, `xxhdpi.png`, `xxxhdpi.png` - legacy launcher fallbacks (36/48/72/96/144/192 px)
- `android/*-background.png` - adaptive icon background layer (navy)
- `android/*-foreground.png` - adaptive icon foreground layer (logo, transparent background)
- `android/*-monochrome.png` - themed icon monochrome layer
- `android/playstore.png` - 512x512 store listing icon

These are referenced in `config.xml`. To regenerate after changing the source logo, run the icon generator script or recreate the files at the sizes above.
