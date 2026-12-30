# Kantho Studio

Kantho Studio is a Bangla voiceover web app. Write or polish a script with Gemini, choose a voice and delivery style, generate a voiceover, and save takes locally for later playback.

## Features

- Bangla script editor with AI-powered script polishing.
- Gemini voice generation with selectable voices, language, and delivery styles.
- Audio waveform playback, playback controls, and WAV download.
- Up to 20 saved takes stored in browser IndexedDB, with load, download, and delete controls.
- Progressive Web App installation and offline playback for saved takes.
- Local preferences for voice, language, style, and playback speed.

## Requirements

- Node.js 20.19+ or 22.12+.
- npm.
- A Gemini API key with access to the configured Gemini models.

## Local setup

Install dependencies:

```sh
npm install
```

Create the local environment file and add your Gemini API key:

```sh
cp .env.example .env.local
```

Edit `.env.local` and set `GEMINI_API_KEY` to your key. Keep this file private; it is ignored by Git.

## Commands

Start the development server:

```sh
npm run dev
```

Run the TypeScript check:

```sh
npm run lint
```

Build the production frontend:

```sh
npm run build
```

The Express server provides the Gemini API proxy. Both script polishing and voice generation require an internet connection and a valid API key.
