# Flutter mobile administration

[English](flutter-mobile.md) · [简体中文](../zh-CN/flutter-mobile.md)

`mobile/` is a runnable Flutter iOS/Android application designed to let the human model take over from anywhere. It intentionally keeps low-frequency server administration out of the primary mobile flow.

Implemented capabilities include:

- QR pairing, an eight-digit one-time code, and administrator fallback login;
- Keychain/Keystore storage and automatic refresh-token rotation;
- pending, answered, and expired queues;
- iOS-oriented four-tab navigation and narrow-screen layouts;
- SSE reconnect with `Last-Event-ID` recovery;
- user-visible chat, compact run details, and lazy raw context;
- one assistant bubble for multiple stream chunks;
- authenticated image previews and file cards;
- quick replies, server-side drafts, chunk sending, and empty-message completion;
- tool selection and JSON argument submission;
- full automation-rule and quick-reply management;
- API-key requests, limits, one-time display, and revocation;
- service status, public profile, and administrator device details;
- idempotent `chunk_id` values and cross-device answer-conflict feedback.

<p align="center">
  <img src="../images/mobile-inbox.png" width="23%" alt="Real Flutter inbox">
  <img src="../images/mobile-conversation.png" width="23%" alt="Real Flutter conversation">
  <img src="../images/mobile-automation.png" width="23%" alt="Real Flutter automation">
  <img src="../images/mobile-keys.png" width="23%" alt="Real Flutter API keys">
</p>

## Run

```bash
cd mobile
flutter pub get
flutter run
```

## First pairing

1. In the web console, choose **Service & devices → Connect a device**, then scan the QR code in the app. It carries the instance URL and an eight-digit, single-use code valid for ten minutes. You can also enter both values manually.
2. If iOS asks for network access, allow it. On a DNS lookup failure, the app retries every two seconds up to ten times. If it is still offline, use the retry action to reuse the scan. Generate a new code if the server reports it is invalid or expired.
3. Once signed in, you can finish a reply or receive a visitor interruption and stay in the same conversation. Editing a draft keeps it in focus. Open **Settings → Analytics** to see request and visitor metrics.

## iPhone notifications

In Xcode, select your development team and bundle ID for Runner. Enable Push Notifications on the App ID and sign the app with a matching provisioning profile. You can install a development-signed Release build on a registered iPhone. Development profiles use the APNs sandbox. TestFlight and App Store distributions normally use production. Check the signed app’s `aps-environment` entitlement. [Apple entitlement reference](https://developer.apple.com/documentation/bundleresources/entitlements/aps-environment)

After configuring APNs on the server, sign in to the app and allow notifications. A new request awaiting a human reply triggers a generic alert. Tapping it opens the relevant conversation. Check notification authorization in iOS Settings. For server variables, mounts, and verification, see [Operations](operations.md#ios-apns).

## Distribution

Use HTTPS for public instances. Configure your own application identifiers and signing. Configure your Android release keystore before distribution and prepare privacy and store materials for store releases.
