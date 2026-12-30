# From here to Google Play and the Microsoft Store

**You**: only you can do it. **Claude**: Claude can do it when you ask.
State on 30 December 2026: both store files are built and tested. What is left needs you.

* **Google Play**: `unity/Builds/pitwall.aab`, not signed with your key yet. Steps 1 to 8.
* **Microsoft Store**: `unity/Builds/PITWALL.msix`, with placeholders for your account. Step 1, step 3 and the part "Microsoft Store". This one is much quicker: no test with 12 people, no fee, no key.

Steps 1 and 2 can start today. The slowest part for Google Play is step 7: the test runs for at least 14 days, and Google's answer after it usually takes up to 7 more.

## What is in this folder

| File | What it is for |
| --- | --- |
| [texts.md](texts.md) | All short texts and fields for both stores |
| `google-play/`, `app-store/` | The long descriptions and the pictures |
| [microsoft/listing.md](microsoft/listing.md) | Texts, fields and pictures for the Microsoft Store |
| [answers.md](answers.md) | Suggested answers for the store forms, with reasons |
| [../privacy.html](../privacy.html) | Draft of the privacy policy |

Nothing of this is online yet.

## 1. Decide

- [ ] **You:** Which contact address may everyone see? It appears on the store page and in the privacy policy. A separate address just for PITWALL is safer than your private one.
- [ ] **You:** Is it fine that Google shows your legal name and country on the store page? It does that for every personal account. If the app ever earns money, Google also shows your full address.
- [ ] **You:** Which name should the app have in the store? The suggestions are in [texts.md](texts.md). You can change it later.

## 2. Open the developer account

- [ ] **You:** Sign up at [play.google.com/console](https://play.google.com/console/signup). You need to be 18 or older, a Google account with 2-Step Verification, a government ID in your legal name, and a credit or debit card for the fee of US$25, paid once. Prepaid cards do not work.
- [ ] **You:** Confirm in Google's "Play Console" app that you have a real Android phone (Android 10 or newer).

Do you already have a personal account from before 13 November 2023? Then the test with 12 people in step 7 is not required.

## 3. Put the privacy policy online

- [ ] **Claude:** Put your contact address into `privacy.html` (the place is marked in yellow) and set the date.
- [ ] **Claude, after your OK:** Publish the page. Its address will be `https://dushyant91.github.io/Pitwall/privacy.html`.
- [ ] **Claude, after your OK:** Add a link to it at the bottom of `index.html` and `drive.html`.

## 4. Finish the app

- [x] The link to the privacy policy is on the About page. It works as soon as the page of step 3 is online.
- [x] The internet permission is gone. The app cannot go online at all.
- [ ] **Claude, optional:** Replace the signs CASINO, LUCKY 7 and POKER in Las Vegas and the word "casinos" in the text about that circuit. Then every gambling question can be answered with a plain "No". It means exporting the circuit and the texts again, and building again.
- [x] The store file is built (30 December 2026). Google's own tool finds it valid: Android 8 or newer, made for Android 16 (API 36), 16 KB memory pages.
- [x] All pictures are new and show the present look.

## 5. Sign the app with your own key

Google Play refuses the present `unity/Builds/pitwall.aab`, because it only carries Android's test signature. The commands below were tried out on a copy with a throwaway key. They ask for the password in the terminal. **Never give that password to Claude.**

- [ ] **You, once:** Create the key. Choose a password when asked; nothing shows while you type.

```powershell
& "C:\Program Files\Unity\Hub\Editor\6000.3.31f1\Editor\Data\PlaybackEngines\AndroidPlayer\OpenJDK\bin\keytool.exe" -genkeypair -keystore "$HOME\pitwall-upload.jks" -alias upload -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=PITWALL upload key"
```

- [ ] **You, once:** Keep a copy of `pitwall-upload.jks` (it is in your user folder) somewhere outside this computer, and the password in a password manager. Do not move the key into `D:\F1`, because that folder goes to GitHub. If you ever lose it, Google can replace it.
- [ ] **You, after every new build:** Sign the file. This makes `pitwall-signed.aab`, the one to upload.

```powershell
& "C:\Program Files\Unity\Hub\Editor\6000.3.31f1\Editor\Data\PlaybackEngines\AndroidPlayer\OpenJDK\bin\jarsigner.exe" -keystore "$HOME\pitwall-upload.jks" -sigfile ANDROIDD -signedjar "D:\F1\unity\Builds\pitwall-signed.aab" "D:\F1\unity\Builds\pitwall.aab" upload
```

- [ ] **You or Claude:** Check the signature. The owner must be "PITWALL upload key", not "Android Debug". No password is needed.

```powershell
& "C:\Program Files\Unity\Hub\Editor\6000.3.31f1\Editor\Data\PlaybackEngines\AndroidPlayer\OpenJDK\bin\keytool.exe" -printcert -jarfile "D:\F1\unity\Builds\pitwall-signed.aab"
```

## 6. Set up the app in the Play Console

You sign in, and Claude can then help in the browser if you like: paste the texts, add the pictures, go through the forms with you. Accepting the terms and sending the forms stays with you.

- [ ] **You:** Create the app: a game, free, with the package name `com.dushyant91.pitwall`. The package name can never be changed.
- [ ] **You:** Fill in "App content" with the help of [answers.md](answers.md).
- [ ] **You:** Fill in the store page and the store settings with the help of [texts.md](texts.md), and add the pictures.
- [ ] **You:** Choose the countries.
- [ ] **You:** Google also offers free games on Windows PCs, in "Google Play Games on PC". PITWALL has not been tested there. You can opt out under Advanced settings > Form factors.
- [ ] **You, optional:** Start an internal test with `pitwall-signed.aab`, and install the app on your own phone from the Play Store. It is ready within minutes.

## 7. Closed test with 12 people

- [ ] **You:** Find at least 12 people with a Google account and an Android phone (Android 8 or newer). Ask 15 to 20, in case some drop out.
- [ ] **You:** Do not put them into the internal test of step 6. Whoever is in that one cannot join the closed test.
- [ ] **You:** Send them the link from the console. All 12 have to stay in the test for 14 days without a break, and really use the app. Google can ask for a longer test if they hardly do.
- [ ] **You:** Collect what they say. Google asks for a summary.
- [ ] **Claude:** Fix what they find, and build new versions during the test.

## 8. Release

- [ ] **You:** Click "Apply for production" on the dashboard. Google asks about the test, about the app, and why it is ready. Claude can draft the answers from the feedback. Google usually replies within 7 days.
- [ ] **You:** Create the release under Production and send it for review.

For every later update: Claude raises the version numbers in `ProjectSetup.cs` and builds, you sign with the same key and upload. If the update adds something listed at the end of [answers.md](answers.md), fill in the forms again.

## Microsoft Store

- [ ] **You:** Open a free account for a person at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com). You need an ID and a selfie.
- [ ] **You:** In Partner Center, click "New product" and choose "Game" (not "MSIX or PWA app"). Reserve the name PITWALL, or another one if it is taken. A reserved name expires after three months without a submission.
- [ ] **You:** Open "Product identity" there and give Claude the three values Package/Identity/Name, Package/Identity/Publisher and Package/Properties/PublisherDisplayName. They are not secret.
- [ ] **Claude:** Put them into `microsoft/identity.json` and make the package again (one minute):

```powershell
powershell -ExecutionPolicy Bypass -File D:\F1\unity\Tools\msix.ps1
```

- [ ] **You:** Start a submission. Upload `unity/Builds/PITWALL.msix`, and fill in the rest with the help of [microsoft/listing.md](microsoft/listing.md) and [answers.md](answers.md). The Store signs the package itself.
- [ ] **You, recommended:** First publish it only for yourself: "Private audience" under Visibility, with your own Microsoft account in the group. Install it from the Store and play a race. This choice is gone once the app has been public. The game itself is tested, but this package has never been installed: Windows only does that with a signature.
- [ ] **You:** Then open it to everybody. The check by Microsoft can take up to three business days.

## Later: App Store

- [ ] **You:** A Mac with Xcode 26 or newer, an iPhone and an iPad for testing, and a membership in the Apple Developer Program for US$99 a year. Apple shows your legal name as the seller.
- [ ] **You:** Install "iOS Build Support" for Unity 6000.3.31f1 in Unity Hub.
- [ ] **Claude:** Create the Xcode project on this PC (`BuildIOS`) and check the privacy file that Unity puts into it.
- [ ] **You:** Build, sign and upload it on the Mac. Claude can guide you.
- [ ] **Claude:** Compare the pictures in `app-store/` with the real iPhone and iPad app.
- [ ] **You:** Fill in App Store Connect with the help of [texts.md](texts.md) and [answers.md](answers.md), and send the app for review.

## Sources

Microsoft, read on 30 December 2026: [reserving the name](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/reserve-your-apps-name), [who can see the app](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/visibility-options), [certification](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-certification-process).

Read on 25 December 2026: [developer account](https://support.google.com/googleplay/android-developer/answer/6112435), [checking your phone](https://support.google.com/googleplay/android-developer/answer/14316361), [creating the app](https://support.google.com/googleplay/android-developer/answer/9859152), [app content](https://support.google.com/googleplay/android-developer/answer/9859455), [signing](https://developer.android.com/build/building-cmdline), [upload key](https://support.google.com/googleplay/android-developer/answer/9842756), [tests](https://support.google.com/googleplay/android-developer/answer/9845334), [the test with 12 people](https://support.google.com/googleplay/android-developer/answer/14151465), [pictures](https://support.google.com/googleplay/android-developer/answer/9866151), [games on PCs](https://developer.android.com/games/playgames/publish-deploy), [Apple's membership](https://developer.apple.com/support/enrollment/).
