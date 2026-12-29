# FrameForge development

Read PROGRESS.md and ARCHITECTURE.md before changing this editor. Continue the next unverified milestone. Preserve unrelated files and follow the user's RTK command convention.

* Keep the editor a static, local-first site. No media uploads, analytics, server dependencies, native wrappers or startup AI models.
* Use strict TypeScript. Keep the versioned, serializable project in one Zustand store. Changes pass through Immer transactions. Store no Files, frames, URLs or playback clocks there.
* Use integer microseconds, half-open source intervals and the shared timeline evaluator. Never introduce independent preview and export edit rules. Validate project documents before activation. Add a migration and fixture when changing the schema.
* React owns controls and layout. Keep decoding, clocks, composition, storage and encoding outside components. Bound queues, await writes and release resources on cancellation, failure and project changes.
* Gate features on real capabilities. Keep unavailable commands out of the interface. Prefer an explicit error over silent media loss.
* Run npm run typecheck, npm run lint, npm test, npm run build and npm run test:e2e when supported. Check an actual exported file for media changes. Update PROGRESS.md after each milestone with verified results, limitations and next steps.
