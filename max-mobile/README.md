# MAX Mobile — Android / Expo Companion

React Native + Expo 54 companion app for MAX AI.

## Screens

- **Assistant (`app/(tabs)/index.tsx`)**: Conversational command interface with live backend/WebSocket status, inline high-risk approval prompts, and interruptible `expo-speech` TTS.
- **Tasks (`app/(tabs)/tasks.tsx`)**: Live task list synced with Windows backend, Approve/Reject & Cancel controls.
- **Controls (`app/(tabs)/explore.tsx`)**: Remote Windows PC telemetry & screenshot trigger, Emergency Stop toggle, and permission-gated Android local actions (Contacts lookup & Dialer handoff).
- **Devices (`app/(tabs)/settings.tsx`)**: Backend URL config, 6-digit pairing handshake, TTS preferences, and desktop notification feed.

## Running

```powershell
npm install
npx expo start
```

Type-check and lint:
```powershell
npx tsc --noEmit
npm run lint
```
