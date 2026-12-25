<div align="center">

<img src="build/icon-source.png" width="128" alt="DeskLLMPet icon" />

# DeskLLMPet

**An animated desktop pet that shows your DeepSeek API balance, chats with you, and can be extended with plugins.**

[![Code license: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![Art license: CC BY-NC-SA 4.0](https://img.shields.io/badge/art-CC%20BY--NC--SA%204.0-orange.svg)](assets/animations/CREDITS.md)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-lightgrey.svg)](#getting-started)
[![check](https://github.com/Blex01000001/Desk-LLM-Pet/actions/workflows/check.yml/badge.svg)](https://github.com/Blex01000001/Desk-LLM-Pet/actions/workflows/check.yml)

<img src="docs/assets/02.jpg" width="90%" alt="The pet on a desktop next to the AI chat window" />

</div>

## Built on two open source projects

| Project | What this repository uses | License |
|---|---|---|
| [isKage/desk-llm-pet](https://github.com/isKage/desk-llm-pet) | The application itself. This repository is a modified version of it. | MIT, © 2026 isKage |
| [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) | The pet animations (`.webm` files). | Code: MIT, © 2026 PC2005-cloud. Character art: CC BY-NC-SA 4.0 |

Thank you to both authors. The character has its own creators, credited under [Credits and license](#credits-and-license). **The art may not be used commercially.**

## Features

- **Animated pet**: plays transparent WebM animations at random while idle, and reacts when you click or drag it.
- **Characters**: switch between 大肥魚 and four original characters from the right-click menu, or add your own.
- **API balance bubble**: shows your DeepSeek balance on double-click and every 30 minutes by default. You can change the interval, turn it off, or show your own phrases instead.
- **AI chat**: a built-in plugin with multiple conversations, streamed replies and locally saved history.
- **Plugins**: install `.dlmpet` packages from the settings window, without changing the code.
- **Settings**: size, opacity, cropping, bubble position and animation selection.

The app's interface and the documentation in `docs/` are in Chinese.

## Getting started

You need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/) 22.12 or later, and Windows 10 or later or macOS 13 or later.

```bash
git clone https://github.com/Blex01000001/Desk-LLM-Pet.git
cd Desk-LLM-Pet
```

### Windows

Double-click `update-and-start.bat` in the project folder. It downloads the latest code, installs dependencies when they have changed, and starts the pet. Use the same file every time you want to update or start it. If the update fails, for example because you are offline, it starts the version you already have.

### macOS

```bash
npm install
npm start
```

The first start also downloads Electron, so it takes longer.

> The installers on the upstream Releases page contain the original app, not the changes in this repository.

## Using the pet

| Action | Result |
|---|---|
| Click | Plays a reaction animation |
| Double-click | Shows the API balance, or one of your phrases if the balance bubble is off |
| Drag | Moves the pet |
| Right-click | Opens the menu, including character and action selection, settings and plugins |

To show your balance, right-click the pet, open the settings, and enter an API key from the [DeepSeek platform](https://platform.deepseek.com/api_keys) on the API page. The chat plugin uses the same key unless you give it its own.

To use your own animations, see [Customize icons and animations](docs/guide/customize.md).

## Security notes

- **Your API key is stored unencrypted** in the app's configuration file on your computer. It is sent only to the API address you configure.
- **Plugins are not sandboxed.** They run with full access in the app's main process, so install only plugins you trust.

## Development

```bash
npm run dev             # Development mode
npm run dev:tools       # Development mode with DevTools
npm run check           # Static checks and tests, also run by CI
npm run check:renderer  # Smoke test in a real Electron window
npm run build:win       # Build the Windows installer into dist/
npm run build:mac       # Build the macOS disk images into dist/
```

The app is built with [Electron](https://www.electronjs.org/) and plain HTML, CSS and JavaScript.

## Documentation

These pages are in Chinese.

| Page | Contents |
|---|---|
| [Install, upgrade and uninstall](docs/guide/install.md) | Setup and removing local data |
| [Configuration](docs/guide/configure.md) | API, balance bubble, animations and appearance |
| [FAQ](docs/guide/faq.md) | Common problems |
| [Installing plugins](docs/plugins/installing.md) | Installing and managing plugins |
| [Plugin development](docs/plugins/development.md) | Writing plugins |
| [Architecture](docs/dev/architecture.md) | Processes, windows and IPC |
| [Contributing](CONTRIBUTING.md) | Setup and required checks |
| [Changelog](CHANGELOG.md) | Changes in each version |

## Credits and license

### Code

The code is released under the [MIT License](LICENSE), © 2026 isKage. It comes from [isKage/desk-llm-pet](https://github.com/isKage/desk-llm-pet), with modifications made in this repository.

### Animations and character

The four characters in [assets/characters](assets/characters/README.md) are original to this repository and covered by the MIT License. They are not official mascots of any AI company.

For 大肥魚, the MIT License does **not** cover the character art. The animations come from [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet), and the character is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): give credit, do not use it commercially, and share adaptations under the same license. The app icon and screenshots show the same character, so treat them the same way.

- **Original character, "溟月"**: [@上善无形](https://space.bilibili.com/4456176) on Bilibili
- **DeepSeek whale maid version, "大肥魚"**: [@ZipZipPipe](https://space.bilibili.com/4168597) on Bilibili
- **License statement**: [original post on Bilibili](https://www.bilibili.com/opus/1247156596114456581) (Chinese)

This is a fan-made character, not an official DeepSeek one. dsh-pet also asks public derivative works to link to its repository. The source version of the files is recorded in [CREDITS.md](assets/animations/CREDITS.md).
