Android 12+ splash screen uses `www/img/splash-native.png` (1024x1024) via the `AndroidWindowSplashScreenAnimatedIcon` preference in `config.xml`.

The boot splash shown inside the WebView uses `www/img/splash-icon.png`.

Keep both images square and centered. No legacy density-specific splash PNGs are needed for cordova-android 12+.
