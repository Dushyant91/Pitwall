# Microsoft Store

Everything here can be pasted as it is. The lengths fit the limits of Partner Center (read on 30 December 2026).

## Texts

**Product name**: `PITWALL`. If it is taken: `PITWALL: Learn and Race`. You reserve it as the first step, and it has to be the same as `displayName` in [identity.json](identity.json).

**Description** (10,000 characters at most, no web addresses): the file [description.txt](description.txt)

**Short description** (best under 270 characters)

```
Learn how Formula 1 works, one step at a time, then drive all 24 Grand Prix circuits in 3D. Ten short chapters, 11 teams, dry and wet races, pit stops, photo mode. No account, no ads, no purchases.
```

**What's new in this version**: leave it empty for the first release.

**Product features** (one line each, 200 characters at most)

```
All 24 Grand Prix circuits of the 2027 calendar at their real length
```
```
The cars of all 11 teams
```
```
Three levels: Easy brakes for you, Rookie helps you steer, Pro has real-world grip
```
```
Dry and wet races against up to 9 other cars, with tyres that heat up and wear
```
```
Pit stops, battery boost, slipstream, track limits and damage
```
```
Ten chapters that explain the sport, and seven challenges to try what you have learned
```
```
Instant replay with TV cameras, and a photo mode
```
```
Keyboard or controller
```
```
Works offline: no account, no ads, no purchases, no data collected
```

**Copyright**: `2026 [your name]`

## Fields

| Field | Suggestion |
| --- | --- |
| Category | Games, Racing & flying |
| Price | Free |
| Does the product access, collect or transmit personal information? | No |
| Privacy policy | `https://dushyant91.github.io/Pitwall/privacy.html` (only works once the page is published) |
| Website | `https://dushyant91.github.io/Pitwall/` |
| Support contact | `[your public contact address]` |
| Age rating | The same questionnaire as at Google. Use [answers.md](../answers.md), "Content rating" |
| Input, minimum | Keyboard |
| Input, recommended | Controller |
| System features | Single player, Xbox controllers supported. Not: Xbox Live, multiplayer, purchases |

**System requirements**

| | Minimum | Recommended |
| --- | --- | --- |
| Windows | Windows 10, version 1809, 64-bit | Windows 11 |
| Graphics | DirectX 11 | A graphics card of its own, as fast as an NVIDIA GTX 1650 |
| Video memory | | 4 GB |
| Memory | 8 GB | 16 GB |

Only one PC has been tested so far: Intel Core i5-9300H, 16 GB of memory, NVIDIA GTX 1650. The minimum values are an estimate. The game has not been tried on a graphics chip built into the processor; on such a PC it starts with the graphics level "Fast".

**Why does the app need the capability runFullTrust?** Partner Center asks this under "Submission options":

```
PITWALL is a classic Windows desktop game (Win32), made with the Unity engine and packaged as MSIX. runFullTrust is only declared because every packaged Win32 program needs it to start. The game installs no services or drivers, does not ask for administrator rights and does not use the internet. It reads the keyboard, the mouse and a game controller, saves the player's settings and lap times in its own app data, and writes screenshots to the folder "PITWALL" in Pictures when the player clicks "Save photo".
```

**Notes for certification**

```
No account is needed and the game works offline. Everything can be opened from the first screen: "Learn" holds ten chapters, "Drive" holds 24 circuits. For a quick look at a race, choose Drive and then "AI demo lap": the car drives by itself. Esc pauses, F11 switches between full screen and a window. It is an unofficial fan project; "About & credits" on the first screen names the authors and licences of the material that others made.
```

## Pictures

| File | Where it goes |
| --- | --- |
| `screenshots/1` to `8` | Screenshots, Desktop (1920 x 1080) |
| `poster-1440x2160.png` | 2:3 poster art |
| `box-2160x2160.png` | 1:1 box art |
| `tile-300x300.png` | 1:1 app tile icon |
| `hero-3840x2160.png` | 16:9 super hero art. It must not contain any text |
