# Suggested answers for the store forms

The answers describe version 2.0.0 as it was on 25 December 2026. You send them in your own name, so read them once before you click Submit.
[What would change these answers](#what-would-change-these-answers) is at the end.

## What was checked

The answers come from the app itself, not from memory:

| Checked | Result |
| --- | --- |
| Permissions in the store file `unity/Builds/pitwall.aab` | Internet, vibration, and one internal permission of Android's own libraries. No location, camera, microphone, contacts, files or advertising ID |
| PITWALL's own code | Nothing in it sends or loads anything over the internet |
| Unity's online services (analytics, crash reports, performance reports, ads) | Switched off, and their code is not in the store file |
| Windows test build, watched for 45 seconds while running | No connection to the internet |
| All texts of the app, searched for sensitive words | Two places, see [Content rating](#content-rating) |

**What the app saves, on the phone only:** race settings, best laps, medals, the ghost of your fastest lap, finished chapters, quiz and reaction results, sound on or off. Race photos too, when the player taps "Save and share".

**Why is the internet permission there?** Unity adds it by itself. PITWALL does not use it. The six links on the About page open in the phone's browser.

**Not checked:** network traffic on a real phone, and anything about an iPhone version, because none has been built yet.

## Google Play: App content

In the Play Console: Monitor and improve > Policy and programs > App content. Do the first three first, because Google wants them before the target audience.

| Form | Answer | Why |
| --- | --- | --- |
| Privacy policy | `https://dushyant91.github.io/Pitwall/privacy.html` | Required even when an app collects nothing. The page has to be online first |
| Ads | No, my app does not contain ads | There are none, and no advertising code |
| Sign-in details | Nothing is restricted | There is no account, and everything is open from the first screen |
| Advertising ID | No | The permission for it is not in the app |
| Financial features | None of them | |
| Health features | None of them | |
| Government or news app | No | |
| Permissions form | Should not appear | It is only for sensitive permissions such as SMS or call logs |

### Data safety

**"Does your app collect or share any of the required user data types?" No.**

The questions about encryption and deletion belong to "Yes" and fall away. Check the summary and submit it: Google wants the form even from apps that collect nothing.

Why each kind of data is a "No":

| Data | Why it does not count |
| --- | --- |
| Settings, lap times, medals, quiz results | They are saved on the phone and never sent off it. Google does not ask for data that stays on the device |
| Race photos | They are pictures of the game. PITWALL never looks at other photos. A picture only leaves the app when the player taps "Save and share" and picks where it goes, and Google does not count that as sharing |
| Tilt of the phone | Only read while "Tilt the phone" steering is on, to turn the wheel. Not saved |
| Backup of the phone | If it is switched on, the phone puts the saved progress into the player's own Google backup. You never see it |

### Content rating

The form asks for an e-mail address (the rating bodies write to it) and a category: choose **Game**. The exact questions only show up in the console. Answer by topic:

| Topic | Answer | Why |
| --- | --- | --- |
| Violence | No | Cars can hit walls and each other: sparks fly and a front wing can break. Nobody is hurt. No fights, weapons or blood |
| Fear or horror | No | |
| Sex or nudity | No | |
| Bad language | No | |
| Alcohol, tobacco, drugs | No | Not in the texts and not on the boards beside the track |
| Gambling, with real or play money | No | There is nothing to bet on and nothing is won by chance |
| Gambling shown or mentioned | **Yes, if this is asked** | In Las Vegas, neon signs beside the track say CASINO, LUCKY 7 and POKER, and one sentence about that circuit mentions casinos. They are scenery only |
| Real death or injury mentioned | **Yes, if this is asked** | The History chapter has one sentence about the deaths of Ratzenberger and Senna in 1994 and the safer cars that followed. No pictures |
| Users can talk to each other or share things with each other | No | No chat, no accounts, no online play |
| Location is shared | No | The app cannot read it |
| Things can be bought in the app | No | |
| Open internet access inside the app | No | The links on the About page open in the phone's browser |

If you would rather answer the gambling topic with a plain "No", Claude can change the three signs and the sentence before the release (see the [checklist](checklist.md)).

A wrong answer can get an app removed. When a question does not fit any row here, ask Claude before you answer it.

### Target audience

**Choose 13–15, 16–17, and 18 and over.** Leave the groups under 13 empty.

* The texts explain engineering, strategy and rules. They are written for teenagers and adults.
* Google says to pick a group only if the app was designed for it. Any group under 13 also brings the extra rules of the Families policy.
* Younger children can still use the app if their parents allow it.
* If the form asks whether the store page could attract young children by mistake: No. The pictures show realistic cars and lessons, no cartoon figures.

## App Store

For later, when there is an iPhone version.

| Form | Answer | Why |
| --- | --- | --- |
| App privacy | Data Not Collected | Same facts as above. Apple only counts data that leaves the device |
| Age rating: contests | Infrequent | Apple names quizzes as an example, and there is one. Players never compete with each other |
| Age rating: everything else | None or No | No violence, gambling, bad language, web browser, chat or ads. The Las Vegas signs are no gambling: nothing can be bet |
| Expected age rating | 4+ | "Infrequent contests" is allowed at 4+ |
| Encryption | No question expected | The project already states that it uses no encryption that Apple would have to check |
| Content rights: does the app contain material by others? | Yes | Car model, recordings, photos, people, circuit maps and fonts come from others. Their licences are in [unity/CREDITS.md](../unity/CREDITS.md). They do not cover team names and colours, which the app uses for identification only. Apple asks you to confirm your rights yourself |

Apple also wants a technical privacy file from every app and its libraries. Unity brings its own; check it in the first iOS build.

## What would change these answers

Fill in the forms again if one of these is added: crash reports or statistics, online leaderboards, accounts, ads, purchases, multiplayer, or new content with violence or gambling.

## Sources

Read on 25 December 2026: [App content](https://support.google.com/googleplay/android-developer/answer/9859455), [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [content rating](https://support.google.com/googleplay/android-developer/answer/9859655), [target audience](https://support.google.com/googleplay/android-developer/answer/9867159), [Apple's age ratings](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/), [Apple's privacy details](https://developer.apple.com/app-store/app-privacy-details/).
