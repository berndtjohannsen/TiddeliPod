# TiddeliPod design

Working specification. Decisions are added as they are agreed. The previous player in `../TiddelipomPlayer` is inspiration only.

## Platforms and look

The player runs in three ways:

- as a Chrome extension
- as a PWA
- directly in a browser

It looks the same on all of them. The look is a phone. The mobile look is the design guideline even when it runs in a browser or as an extension.

The interface is clean, lean, and modern. It shows no pictures and no cover art. The small control icons already described are part of the interface.

The layout is the same phone layout on every screen. It uses the width of the phone it is on, so a narrow phone and a wider phone are both filled. It does not change into a desktop layout. On a wide browser window the player stays within the width of a large phone and is centered. That window draws it as a phone: a dark frame with rounded corners, and the page behind it. On a narrow screen the frame is left off, so the layout fills the phone. The player, the channel list, and the podcast list are separate rounded cards, with a gap between them. Plain CSS does that. No library is used to manage screen sizes.

No widget library is used either. Buttons, lists, the position slider, checkboxes, and the other controls are ordinary HTML elements styled with CSS.

The look and feel still follows ordinary mobile practice. Type is large enough to read, controls are large enough to tap, and rows and spacing follow a single phone column. The font is the phone's own system font. Actions work by tap, not only by hover. On a real phone the layout stays clear of the notch and the home indicator.

On Windows it can also be popped out into its own window. That window is the same phone. It is a separate window, not attached to the tab, and it stays if the tab is closed.

The pop-out control is the usual Windows one: a small window icon with an arrow, in the header. It is shown only on Windows. A phone does not show it. It is also hidden when the player is already in that window.

The app icon is the same mark on each platform. The browser tab uses `favicon.ico` and the 16 and 32 pixel PNG files. A phone home screen uses `apple-touch-icon.png`. An installed app uses `site.webmanifest`, with the 192 and 512 pixel icons. The 48 and 128 pixel files are the sizes a Chrome extension toolbar uses. The header shows that same mark. The installed app asks Chrome and Edge to keep one window. Starting it again brings that window forward, and what is playing keeps going. A browser tab is not covered by that request. Firefox does not use it.

There is only one player at a time. Popping out opens that player in a window sized to the phone. What was playing keeps going in the new window. The page then asks the browser to close the tab. A browser will not close a tab the person opened themselves, so that tab says the player is in its own window and can be closed. The window stays either way. It does not leave a second player behind. If that window is already open, the pop-out brings it forward.

The Chrome extension is there for two reasons. It can read feeds and other addresses that a normal page is not allowed to fetch, and it has a toolbar icon. The pop-out does not depend on the extension. Clicking the toolbar icon opens the one player, or brings it forward if that player is already open.

In the browser and the PWA, a feed is read directly when the feed allows it. When it does not, a small backend fetches that feed for the player. The same backend fetches an episode audio file when the browser is not allowed to download it. The extension does not need the backend for those reads.

The player is prepared for that proxy. It asks the publisher directly. When the browser blocks the read and a feed proxy address is saved in settings, the player adds the encoded feed address to the end of the proxy address and reads the feed text that comes back. This copy ships a temporary proxy address in proxy.json. A blocked feed uses that address, with the feed address added at the end. An address saved in settings replaces it, and clearing that address returns to the shipped proxy. The proxy service is a separate project and will replace proxy.json. A reply from the publisher, including an error, is used as it is. The proxy service is a separate project. When it is built, it is a proxy with a passive cache. The backend fetches a feed only for an address already in this user's list, and returns it to that player. The last good copy is kept for that address. The next open or refresh uses the copy while it is fresh. When the copy is missing or old, the backend asks the publisher again and sends the stored Last-Modified time, so an unchanged feed is not downloaded again. If the publisher does not answer, the player shows the last copy. The copy is updated only when the player asks. There is no timer that downloads feeds while nobody has the player open. That active refresh waits until one server is refreshing the same feeds for many users. The cache holds the feed, not the episode audio. The audio stays on the publisher's server. GitHub Pages has no backend, so this works only where the backend is running.

## What it plays

Channels: streaming audio of the kind internet radio stations provide.

Podcasts: included, and very similar to the previous player. A podcast is an RSS feed. The user adds feeds, sees the episodes, and plays them from the phone.

If access to a feed is part of its URL, the player fetches that URL as given. The previous player worked this way and had no separate login. That is the only private-feed support. A username and password, a store subscription, and an episode address that expires are not part of this spec.

## Streaming and download

The main use is streaming. Download is not built. Streaming is enough for now.

If download is added later, it stays quiet. There is no download control on the episode row. That place keeps the information control for the episode text. The player stores the newest unplayed episode of each podcast, and only that one. A live channel is not stored. The download runs on a phone, on Wi-Fi, and only while the player is open. A computer keeps streaming. When the browser says the connection is mobile, or data saving is on, the player does not download. When the browser cannot tell, it also does not download.

A stored episode can be played with no internet connection. When an episode is already stored, play uses that copy. A quiet mark on the episode shows that the copy is on this device. Downloaded episodes are not shared between devices.

One setting controls the stored episodes: the maximum space. When that space must be freed, the oldest stored episode is removed first. When a stored episode is marked played, its copy is removed, so the next newest unplayed episode can be stored. An episode the browser will not let the page save stays streamed. Saving that episode would need the later proxy.

## Shared library

The user's current list of podcasts and channels is shared between devices. Podcast playback positions are shared too, and so is the mark that an episode has been played. The episode or channel the player is aimed at is shared as well. Downloaded episodes are not.

The list stays in the browser until OneDrive or Dropbox is connected. The first visit reads the published `tiddelipod.json` and stores it. A refresh uses that stored list. Clearing the site's stored data drops it, and the next visit starts again from the published file.

The podcast list, the playback positions, the played marks, and the current play choice are one file. Its name is `tiddelipod.json`. The file's own date decides which copy is current, so the file has no timestamp field. The play choice is the episode or channel shown in the player, or nothing when the player is aimed at nothing. Giving the list to another person does not send that choice.

A podcast position is only the current playback position. It is kept for every episode that has been started.

Which copy of the shared file is current is decided by the file's own date. The newest write of the whole file wins. A position can be lost if two devices each save from an older copy. That is acceptable. No separate time is stored with each episode.

When a podcast is started, the player reads the latest position.

While the player is in use, it updates the shared list when podcasts or channels are added or removed. While something is playing, it slowly updates the current podcast position, so listening can continue on another device.

The choices that belong to the library travel in a second file, tiddelipod-config.json, beside the list. It holds whether the next episode starts, and the feed proxy address. A change is written at once. A newer choices file is taken even while sound is playing, because it does not replace the list. A missing file is written from this player. Last save wins for that file alone, so a position save does not rewrite the choices. Volume and speed stay on the device. Giving the list to another person still sends only the podcasts and channels.

At start, when OneDrive, Dropbox, or Google Drive is connected, the lists wait for the shared file. After a moment a line says the shared profile is being checked. If the file does not answer within about eight seconds, or the read fails, the list already on this device is shown and the line says so. An answer that arrives after that still replaces the list when the file is newer. The player tries to update itself when the shared information changes, within reason. If it is actually playing something, it does not need to do anything about that. While sound is playing, the position keeps being written and a newer file waits. When the sound stops, when the player is shown again with nothing playing, or when an episode or channel is started, a newer file replaces the list. Starting playback reads that file first and uses its position. The first time OneDrive, Dropbox, or Google Drive is connected, a missing file is written from this player, even during playback. A file already there is the list, and it is applied once nothing is playing.

OneDrive keeps that file. Settings has Connect OneDrive. The first time, Microsoft's page asks the user to allow the player's own folder, Apps/TiddeliPod, and nothing else. The file there is tiddelipod.json. The phone, Firefox, and the computers then share it. No OneDrive app has to be installed. The connection is remembered on the device. Disconnect forgets the connection on this device and leaves the file in OneDrive. The Microsoft application id for this copy is in onedrive.json. A copy that uses its own Microsoft app replaces that id. The redirect addresses stay on the Microsoft app, and the player sends the address in the browser.

Dropbox is the same kind of share, with the user's own Dropbox app. Settings has an app key field. The key typed there is kept on that device. A hosted copy may also put a key in dropbox.json, and the typed key replaces it. Connect Dropbox sends the user to Dropbox's page. The file is tiddelipod.json in the folder Dropbox creates for that app. The folder's name is Apps, then the app's name. No Dropbox app has to be installed, and no app secret is used. The connection stays until Disconnect. When more than one of OneDrive, Dropbox, and Google Drive is connected, the one connected last keeps the list. File sharing is experimental. The Dropbox app is scoped access, App folder, with public clients allowed, and the permissions files.metadata.read, files.content.read, and files.content.write. The address in the browser must be registered on that Dropbox app.

Google Drive is the same kind of share. Settings has Connect Google Drive. The first time, Google's page asks the user to allow the player's own app folder, and nothing else. The file there is tiddelipod.json. No Google Drive app has to be installed, and no client secret is used. The connection is remembered on the device. Disconnect forgets the connection on this device and leaves the file in Google Drive. The Google client id for this copy is in google.json. A copy that uses its own Google app replaces that id. The page address must be registered on that Google app, and the Drive interface must be turned on. The player sends the address in the browser.

## Main screen

The main screen is very similar to the previous player.

From top to bottom:

- A header with the headphone mark, the player name, a help control, an add control, and a settings control. Help opens a page that shows `help.md`. That file can be edited. The page reads it again each time help is opened. The version number is at the top of settings. The sleep control is an alarm clock on the title row, to the left of Bluetooth, so it reads as a timer. It offers 15, 30, 45, and 60 minutes. Over the last minute the sound fades out, then playback stops. While it fades, the alarm says Fade, a line says Fading out, and the volume slider itself is replaced by the words Fading out, so the control a sleepy hand reaches for explains the quiet sound. The volume the user chose stays for the next play. Before that, the icon shows the minutes left, with min. Off cancels it and brings that volume back at once. While the fade is on, any button brings the chosen volume back and leaves the audio playing. A sleepy tap only restores the sound. The next press does that button's usual job. The play button shows the play icon during the fade. Sleep keeps running until that last minute. A refresh clears it. The headphone mark returns to the main screen: the player and the lists. It closes the add screen, the settings screen, and any description or remove panel. The update notice stays until it is confirmed. The version is written only in `version.json` and shown as v.1.2.3. At start the player reads that file. The first visit stores the number on the device. When the number has changed, the player asks the user to confirm that the software is being updated. The notice stays until it is confirmed.
- The audio controls and a line showing what is playing now. For a podcast the line is the episode title. For a channel it is the channel name followed by (LIVE). While sound is playing, three short bars beside that title move. They stop when playback pauses, and they are not shown when nothing is chosen. The row that is sounding shows its name in blue. While an episode is sounding, its podcast name is blue as well. The header and these controls stay in place.
- A channels section. A channel shows a play control, its name, an information control, and a remove control. The information control is the same kind of icon as on a podcast, and it opens the channel description. A channel with no description has no information control. Removing a channel or a podcast asks for confirmation first. Reorder on the heading replaces the row controls with up and down. Done brings those controls back. The order is kept with the shared list. A light line separates the channels. The channel and podcast lists scroll beneath the controls.
- A podcasts section. A podcast shows its headline until it is clicked. The headline includes the episode count and the date of the newest episode, as in 351 episodes - Nov 26, 2026, on one line when those are known and the line fits. When a later read has found an episode that was not there before, the headline also says New. On a narrow phone that line may wrap, so it does not run into the information icon. A small chevron on the headline shows that the click opens the episodes. It then opens the newest episodes, about three at a time, in its own short scroll. Scrolling shows older episodes that are already known. It does not fetch them again. Clicking that headline again folds the list. Opening another podcast folds the one that was open. A light line separates the podcasts. Reorder on the heading folds the episodes and replaces the row controls with up and down. Done brings those controls back. The order is kept with the shared list. The information, refresh, and remove controls do not open or fold the list. An episode shows a play control, the title, the played time and the length as in 1:03/30:00, the publication date, a checkmark to mark it played, and an information control. The length comes from the feed. When the feed does not give one, it appears once the episode has been played. The information control opens the episode text from the feed, in the same popup as a podcast description. When the feed stores that text as HTML, the panel shows the readable text, not the markup. An address in that text is a link. The episode page is shown when the feed gives one. The rest of the phone stays still.

A podcast is fetched again in three ways. Each podcast has an information control, a refresh icon, and a remove control on its top row. The information control shows the podcast description and its website, in a popup over a dimmed screen. When the feed stores the description as HTML, the panel shows the readable text, not the markup. An address in that text is a link. Each episode has the same kind of information control, and it opens that episode's text.

When a fetch finds an episode that was not there at the last read, the player marks that episode in the list, and the podcast headline says New. The first read of a podcast only remembers the episodes, so adding a show does not mark every episode as new. The mark stays until that podcast is opened and then folded. A mark in the list is enough. There is no notification outside the player. The remembered episode addresses stay on this device and are not shared. The Podcasts header has a refresh-all control. It refreshes every podcast. The player also fetches the podcasts when it starts, and again when the player is shown after being in the background. If that start, or a later feed read, lasts more than a moment, a small waiting ring appears beside Podcasts. It leaves when the feeds are in.

## Configuration

There are two kinds of configuration. The main screen opens them with icons in the header, not text buttons. A help icon opens the help page. An add icon opens podcast and channel management. A settings icon opens general configuration.

Podcast and channel management is a separate page. There the user adds and removes podcasts and channels.

On that page the user can enter an RSS URL or an audio URL directly, and can search for podcasts. The behavior follows the previous player: a URL is added directly, and a name is searched so the user can pick a podcast and add its feed. The previous UI is not the guide.

An RSS URL adds a podcast. An audio URL adds a channel. A channel is a live stream, or any other use case that exposes an audio stream.

Adding a channel works as in the previous player. The user enters a name and the audio URL, both required, and a description, which is optional. The Channels tab shows the stations from `channels/index.json` as a row of choices. The channels of the selected station are listed under it, and another station is one tap. The row stays in place while the list scrolls. Each channel has a checkbox and, when it has a description, the same information icon as a podcast. Checking it adds the channel. Clearing it removes it, without a question. A channel already in the list is checked. A station file is read when that station is selected. A button, Add a stream by address, opens the name and audio address fields, for a stream that is not in a station file. These files are ordinary addresses, so GitHub Pages can serve them. The site does not have to list the folder. The add screen has three tabs: Podcasts, Channels, and Import/Export. Podcasts takes a name or an RSS address. A name is searched. Search sits under the name, above the language and topic, so a new search stays in view. The results open under those choices. Language chooses Apple's store, and Any uses the US store. Topic keeps the shows whose subject matches. An empty name with a language or a topic lists the popular shows for that choice. The results scroll in their own list. Each show has the information icon and a checkbox. Checking it adds the feed. Clearing it removes that show, without a question. A show already in the list is checked. An address is added directly. Adding a podcast or a channel leaves that tab open. The add fields stay above the list of podcasts already subscribed. That list scrolls on its own and uses the same row: the information icon and a checkbox. The icon opens the description from the feed. Clearing the check removes the show, without a question. Channel takes the name, audio address, and description. Export writes the current list, and on a phone opens the share sheet when the browser can share a file. Import asks for a file or an http or https address. Podcasts and channels are the same list. Adding or removing an item writes `tiddelipod.json`, and so do a playback position and a played mark. An address that is already in the list is left as it is. With or without a shared folder or OneDrive, this browser keeps the list. The first visit reads `tiddelipod.json`. A refresh uses the stored list.

The Import/Export tab is a way to share podcasts and channels between users. Export writes `tiddelipod.json` with the list only. On a phone, when the browser can share a file, Export opens the share sheet. Otherwise the browser saves the file. Playback positions and played marks are not in that file. Import asks whether the list is a file or an address, and then adds entries. It does not replace the list already there. An item whose URL is already present is left as it is. Nothing already there is removed. When it finishes, a short line says how many podcasts and channels were added, and how many were already in the list.

General configuration is a separate page, opened by the settings icon. Appearance is one group. Dark theme stays on this device. Playback choices are one group. Shared profile is one group. File sharing is experimental. OneDrive, Dropbox, or Google Drive keeps the same podcasts, channels, listening place, and played marks on a phone and in another browser. The option in use is marked. Until one is connected, none is marked. The note under each says that this keeps the shared profile for a phone and another browser, then where the file is kept. Dropbox also explains the app key. Connect OneDrive sends the user to Microsoft's page. Dropbox asks for the user's own app key, then Connect Dropbox sends them to Dropbox's page. Connect Google Drive sends the user to Google's page. The log is another. Credits is a button at the end of this page. It opens the names of the other people's code and the services this player uses, and each name is a link. The version number is at the top of this page. More choices are added to a group, and a new group is added when they are a different kind of choice. Each choice is kept in this browser. A first visit reads `defaults.json` for the volume, the speed, whether the next episode starts, and the dark theme. A choice already saved on the device is left as it is. The feed proxy address stays in `proxy.json`.

Continue with the next episode is off until the user turns it on. When it is on and an episode plays through to the end, the following episode in that podcast starts. The order is the order of the list. When it is the last episode, playback stops. When the choice is off, playback stops at the end, as before. That choice, and the feed proxy address, are kept in tiddelipod-config.json beside the list when OneDrive or Dropbox is in use.

The log always keeps information: what started, what is playing, and the short notes the player shows. The lines have their own scroll, so opening settings stays at the top of the page. A control copies the lines that are shown. The user can raise it to debug for the address and for the reason a feed, a search, a station list, a save, or Chromecast failed. Debug is not kept. The next start uses information again. Connect OneDrive keeps the list, the positions, and the played marks in the user's OneDrive, in tiddelipod.json. Connect Dropbox keeps that same file in the user's Dropbox. The cloud connected last is the one that is read and written. The maximum space for stored episodes waits with download, and is not in settings yet. The rewind and fast-forward jump length is not in settings yet. The jump length stays at 10 seconds. Further general settings will be defined during development. One example is buffer parameters.

## Playback controls

The player draws its own controls. A podcast and a channel use the same layout. A control that does not apply is disabled.

One button plays and pauses. It shows play while the audio is stopped, and pause while it is playing. While a chosen episode or channel has not started, that button and the play icon on its row show a waiting mark, and the player shows that title at once. When the sound starts, the mark becomes pause, or stop on a channel row. If it cannot play, the mark goes back to play. Rewind and fast-forward jump by a length the user can set. The default is 10 seconds. Each of those buttons is a circular arrow with that number of seconds in the middle. Volume and speed sit on that same row, to the right of the buttons. A first visit starts at half volume. The speaker beside the volume slider mutes. A second press restores the chosen volume. Mute is not kept after a refresh. Dragging the slider sets a new volume and turns mute off. Speed is a small pill on that row, showing the rate, and it is available when the audio allows it. Volume and the position slider use the same thumb. While a podcast is playing, the position track is blue up to the current place. The position slider and its time share the next row.

For a podcast, play starts the episode or continues from where it paused. Pause holds that place. The playback position is a slider. When an episode plays through to the end, it is marked played. If Continue with the next episode is on, the following episode in that podcast then starts. If it is off, or this was the last episode, playback stops. A quiet line separates the episodes. A played episode is dimmed, so it reads as already heard. The title is not struck through.

Live audio is not buffered. Play begins at what is being broadcast now. Pause stops it. The position slider, the rewind and fast-forward jumps, and speed are disabled. Volume stays available.

After pause, the player still shows that channel or episode. Play begins it again from the player. The row does not have to be clicked again. A later visit, and another device that reads the shared list, shows that same choice, paused. Play then continues from the saved place. Sound does not start by itself. While this device is playing, a newer choice from the shared list waits until the sound stops.

## Bluetooth and Chromecast

The player shows the sleep alarm, a Bluetooth icon, and a Chromecast icon beside what is playing.

Bluetooth plays whatever this player is playing, including a downloaded episode. The headset must already be paired and connected. The page cannot pair one. Tapping the icon opens the speaker list before anything is playing. Choosing a speaker sends this player's sound there, and this device's other sounds stay put. This device in the list sends the sound back. The choice lasts until the next start. Chrome and Edge do not offer their own picker. Until the microphone is allowed they only show an unnamed speaker, and choosing it changes nothing. TiddeliPod asks for the microphone so those browsers will name the connected speakers, then turns the microphone off. Nothing is recorded. Firefox on a computer uses the browser's own list. On a phone, and in a browser that cannot choose a speaker, the icon is not shown. Playback follows the headset already connected in the system Bluetooth settings. While an episode is chosen, the player tells the phone the episode title and the podcast name. A channel is told as the channel name, with Live. The phone lock screen can show that, and a car that shows titles over Bluetooth can show it too. The car decides how much it shows. This page does not appear on the car.

Chromecast uses Google's Cast sender. The button stays visible in Chrome and Edge, on a computer or an Android phone. Other browsers do not show it. Tapping it opens the device list before anything is chosen. After a device is chosen, TiddeliPod is used as usual and the sound comes from that device. The player shows that device's name under what is playing. This phone or computer stays quiet. Play, pause, volume, skip, speed, and sleep in TiddeliPod control the device. Choosing another channel or episode changes what it plays. The program on the Chromecast device is Google's own player, so TiddeliPod's screen does not appear there. Tapping the button again disconnects. The sender is loaded from Google and is used under Google's Cast terms. That is the one exception to the permissive-license rule for added packages.

## Files

The shared file is the same kind of JSON as today's exported configuration. Podcasts and channels live in one `feeds` list. A podcast is `type` `rss`. A channel is `type` `live`. An episode is identified by its audio URL, as today. The browser keeps the working list on the device. The first visit reads `tiddelipod.json` and stores it. A refresh reads the stored list. Clearing the site's stored data starts again from the file. When the local server is running it also writes that file, and no other path, so the copy beside the player stays in step. When the page itself cannot read a list address, that server fetches the address and accepts it only when the response is a list. The channels and podcasts that were first shown live in that file, not in the code.

A playback position is only the offset in seconds. Today's saved position also carried a duration and sometimes a time of play. Those are not in this file. `maxEpisodes` from older startup files is not used, because the player shows the episodes it already knows.

The list has its own `description`. It says what the list is, so a shared file can be recognised before it is loaded. It may be empty. The player does not show it yet. Loading a list adds its podcasts and channels, and leaves this library's description as it is.

```json
{
  "version": "1.0",
  "description": "Swedish news and a couple of BBC podcasts",
  "feeds": [
    {
      "type": "rss",
      "url": "https://feed.pod.space/kapitalet",
      "playedEpisodes": [
        "https://example.com/episode-1.mp3"
      ],
      "playbackPositions": {
        "https://example.com/episode-2.mp3": 365
      }
    },
    {
      "type": "live",
      "name": "Sveriges Radio P1",
      "url": "https://sverigesradio.se/topsy/direkt/132-hi-mp3",
      "description": "Sveriges Radio P1 - News and culture from Swedish Radio"
    }
  ]
}
```

`playedEpisodes` is the list of episode audio URLs marked played. `playbackPositions` maps an episode audio URL to its offset in seconds. A channel has `name`, `url`, and `description`. The description may be empty.

Import and export use the same shape, but only the list, because the file is for sharing between users. That file includes the list `description`. A podcast entry then has `type` and `url`. A channel entry has `type`, `name`, `url`, and `description`. Playback positions, played marks, and other personal state are not in that file. Importing adds entries whose URL is not already in the shared list. Existing entries, positions, played marks, and this library's description stay.

These stay on the device:

- General settings that describe this machine, including the maximum space for stored episodes, the volume, and the playback speed. Volume, speed, and dark theme are kept in the browser, so a refresh restores them. Whether the next episode starts, and the feed proxy address, are the exception: they travel in tiddelipod-config.json. The jump length stays at 10 seconds until that setting exists. The maximum space for stored episodes waits until download is built.
- Downloaded audio, if download is added later. A local index remembers each stored episode's audio URL, size, and when it was stored, so the oldest file can be removed first. Only the newest unplayed episode of each podcast is stored.
- The episode URLs found at the previous fetch, so a newly detected episode can be marked. That mark is not shared.

## Suggested tech stack

The player is built from code we write and from features already in the browser. There is no runtime framework and no runtime package. The previous player's code is not reused.

A small backend is part of the stack. It is a Node.js program we write, with no framework. Node.js is open source. The backend fetches a feed, or an episode audio file, when the browser is not allowed to fetch it itself, and returns that response to the player. The feed fetch is the passive-cache proxy described above. The player can call it. The proxy service is a separate project and is not in this repository yet. It is not a general open proxy. The extension can still fetch those addresses itself.

The same HTML, CSS, and compiled script run as the browser page, the PWA, and the Chrome extension.

### Programming language

The player and the backend are both written in TypeScript. One language covers the phone UI, the extension service worker, and the small backend.

TypeScript is open source under the Apache-2.0 license, so it can be used in a commercial product. The browser and Node.js run JavaScript, so the TypeScript compiler turns the source into JavaScript before it runs. That compiler is a development tool. It is not part of the running player.

The source is ES modules, so the player can be split into smaller files. The compiler writes JavaScript modules. No bundler is required.

The code uses `const` and `let`, and `async` / `await` for fetching a feed, reading and writing the shared file, and downloading an episode. Comments are short and in English.

The backend is TypeScript on Node.js. It uses Node's own `fetch` to read a feed or an audio file. It does not use a second language or a server framework.

The extension uses Manifest V3. Its service worker can fetch a feed the page is not allowed to fetch. The browser and the PWA use the backend for that instead. The PWA is a web app manifest and a small service worker. That worker does not keep an old copy of the player. When `version.json` changes, the browser page, the installed app, and the pop-out load the new page, style, script, icons, and shipped settings. A player that is already open reloads onto that version when it is not playing.

The browser features used are:

- `fetch` and `DOMParser` for podcast feeds. No podcast library.
- The audio element for playback.
- Microsoft's OneDrive file interface, called from the browser with no added package. The user connects once from settings. The list file is kept in that user's own OneDrive app folder. The public application id is read from onedrive.json.
- Dropbox's file interface, called from the browser with no added package. The user enters their own Dropbox app key and connects once from settings. The list file is kept in that user's own Dropbox app folder. A typed key is kept on the device. dropbox.json can hold a key for a hosted copy.
- Google's Drive file interface, called from the browser with no added package. The user connects once from settings. The list file is kept in that user's own Google Drive app folder. The public client id is read from google.json. File sharing is experimental.
- The browser's own file storage on the device for downloaded episodes.
- The Audio Output Devices API for Bluetooth and other speakers.
- The Media Session API, so the phone can show the episode or channel that is playing. No added package.
- The installed app's launch rule, so Chrome and Edge bring the open window forward instead of starting a second one.
- Google's Cast sender in Chrome and Edge. The device is chosen first, and TiddeliPod's controls drive Google's player on that device. Other browsers do not show the button.

Control icons are small SVG drawings in the code, not an icon package and not image files.

A package added later must be open source with a permissive license, so it can be used in a commercial product. MIT, BSD, and Apache-2.0 qualify. It is agreed before it is added.

## Not yet decided

Download is not built. The later shape is written under Streaming and download. Whether download is needed at all can wait.

A playlist may be possible. It was not in the previous player. A playlist would be a queue of episodes that play one after another. How it is built and shown is not specified yet.
