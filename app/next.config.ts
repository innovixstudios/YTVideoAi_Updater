import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['@huggingface/transformers', 'onnxruntime-node', 'ffmpeg-static', 'fluent-ffmpeg', 'ws', 'archiver', 'unzipper', 'tar', 'sherpa-onnx-node'],
  // Self-contained server build (server.js + minimal node_modules) — what the Electron
  // wrapper spawns as a child process in a packaged build instead of `npm run dev`.
  output: 'standalone',
  // Belt-and-suspenders alongside the turbopackIgnore comment on DATA_DIR in storage.ts —
  // without this, a dynamic path built from DATA_DIR gets read by Next's file tracer as
  // "might touch anything under data/", copying the entire (real, multi-GB) project data
  // folder into the standalone build. This runs at each user's own PC, not just build time,
  // so it has to stay excluded regardless of how storage.ts's code evolves.
  outputFileTracingExcludes: {
    '*': ['data/**'],
  },
  // @huggingface/transformers (used for offline STT) optionally uses `sharp` for image ops,
  // resolved via a dynamic platform-specific require() at runtime (@img/sharp-win32-x64/etc) —
  // Next's file tracer can't statically see that and drops the native .node binary from the
  // standalone build, which then fails at runtime with ERR_DLOPEN_FAILED the first time
  // anything touching @huggingface/transformers actually runs in the packaged app.
  // Force it into the trace explicitly instead of relying on tracer detection.
  //
  // sherpa-onnx-node (the local TTS engine, replacing the old spawned Piper.exe) has the exact
  // same problem — its native .node addon is resolved via a platform-specific optional
  // dependency (sherpa-onnx-win-x64/darwin-arm64/linux-x64/etc) at runtime, so it needs the
  // same explicit include or it's ERR_DLOPEN_FAILED all over again on whichever platform builds it.
  outputFileTracingIncludes: {
    // '@huggingface/transformers' itself is loaded via eval('require') in
    // transcribe/route.ts (same trick as sherpa-onnx-node below, needed to dodge
    // Next's serverExternalPackages mangling their specifier into a hashed chunk name that
    // doesn't exist at runtime) — but hiding a require() from the bundler's static analysis
    // ALSO hides it from the file tracer that decides what to copy into the standalone build's
    // node_modules, so without an explicit include here the packages are simply missing from
    // the packaged app ("Cannot find module '@huggingface/transformers'"), even though the
    // mangling itself is fixed. Both need to be forced in the same way the native sub-packages
    // below already are.
    '*': [
      // unbzip2-stream + tar decompress/extract the downloaded Piper voice / STT model
      // archives (sherpa-tts.ts, sherpa-stt.ts) — unbzip2-stream in particular was found
      // completely missing from the standalone build's node_modules (confirmed: present in
      // dev, absent after packaging) even though it's a plain static import, not hidden behind
      // eval — Next's tracer just didn't follow it correctly. Forced explicitly like everything
      // else in this list, same "missing from the packaged app despite working in dev" pattern.
      './node_modules/unbzip2-stream/**/*', './node_modules/tar/**/*',
      // @huggingface/transformers itself requires onnxruntime-node internally (a plain,
      // non-evaled require inside ITS OWN source) — normally the tracer would follow that
      // automatically by walking the require graph starting from app code, but eval('require')
      // hides the very first hop (app code → transformers) from static analysis, so the tracer
      // never walks INTO transformers to discover it needs onnxruntime-node either. Same
      // "hiding it from the bundler also hides it from the tracer" problem, one level deeper.
      './node_modules/onnxruntime-node/**/*', './node_modules/onnxruntime-common/**/*',
      './node_modules/@huggingface/transformers/**/*',
      './node_modules/@img/sharp-win32-x64/**/*', './node_modules/sharp/**/*',
      './node_modules/sherpa-onnx-win-x64/**/*', './node_modules/sherpa-onnx-win-ia32/**/*',
      './node_modules/sherpa-onnx-darwin-x64/**/*', './node_modules/sherpa-onnx-darwin-arm64/**/*',
      './node_modules/sherpa-onnx-linux-x64/**/*', './node_modules/sherpa-onnx-linux-arm64/**/*',
      './node_modules/sherpa-onnx-node/**/*',
    ],
  },
  // Pins the workspace root here — otherwise Turbopack walks up looking for the nearest
  // lockfile and picks a random ancestor folder (there's an unrelated one further up the
  // user's PROYECTOS tree), which just produces a spurious warning.
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
