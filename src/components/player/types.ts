export interface LogEntry {
  level: "log" | "info" | "warn" | "error" | "debug" | "dir";
  text: string;
  at: number;
}

export interface PendingEval {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: number;
}
