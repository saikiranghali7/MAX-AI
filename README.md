# MAX AI — Web Dashboard & Conversational Workspace

Next.js 16 + React 19 + Tailwind CSS v4 frontend for MAX AI.

## Features

- **Home Dashboard & AI Chat (`/`)**: Central command bar, prominent Voice Activation orb, quick action shortcuts, suggested autonomous commands, live Agent Activity panel, Markdown + syntax-highlighted code blocks, file attachments, Stop Generation, Regenerate, Edit, Copy, and interruptible Voice TTS.
- **Task History (`/tasks`)**: Filterable autonomous execution traces, step-by-step observations & verifications, Re-run & Cancel.
- **Automation Center (`/automations`)**: Prebuilt & custom reusable autonomous workflows.
- **Connected Devices (`/devices`)**: 6-digit pairing codes for the MAX Mobile Android app, live device list, notifications & remote test commands.
- **Voice Studio (`/voice`)**: Continuous conversation mode, wake word, neural Edge-TTS voice selection, rate/VAD controls, and live microphone testing.
- **System Monitor (`/monitor`)**: Live CPU/RAM/Disk/Battery metrics, open window focus switcher, desktop screenshot capture, security audit logs, and Emergency Stop.
- **Integrations (`/integrations`)**: Diagnostics for LLM providers, Windows agent libraries, Playwright, Voice, and registered tools.
- **Settings & Memory (`/settings`)** & **Profile (`/profile`)**: Backend URL & token configuration, risk approval policy, Light/Dark theme toggle, and persistent long-term memory manager.

## Development

```powershell
npm install
npm run dev
```

Run lint and production build:
```powershell
npm run lint
npm run build
```
