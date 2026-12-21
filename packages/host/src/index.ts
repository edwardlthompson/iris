export { loadConfig, HostConfigSchema, type HostConfig } from "./config.js";
export { MemoryKeyStore, FileKeyStore, type KeyStore } from "./keystore.js";
export { generateX25519, fingerprint, loadOrCreateKeypair, type HostKeypair } from "./keys.js";
export { createLogger, type Logger, type LogRecord } from "./logger.js";
export { PairingService, type PairResult, type PairingSession } from "./pairing.js";
export { Supervisor, type ManagedChild } from "./supervisor.js";
export { HostDaemon, type DaemonOptions } from "./daemon.js";
export { startHostRuntime, lanIpv4, type HostRuntime } from "./runtime.js";
export {
  ALL_BENCH_PACKS,
  formatBenchReport,
  listBenchPacks,
  readLatestBenchReport,
  runBenchSuite,
  type BenchLeg,
  type BenchPackId,
  type BenchReport,
  type BenchRunOptions,
  type BenchTaskResult,
} from "./supervisor/evals/bench/index.js";
