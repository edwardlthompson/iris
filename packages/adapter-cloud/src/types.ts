// Shared contract for the pure-API cloud coding adapters (BUILD_PLAN #25).

export type CloudVendor =
  | "cursor"
  | "claude"
  | "antigravity"
  | "copilot"
  | "codex"
  | "devin"
  | "jules"
  | "openhands";

export type CloudFetch = typeof fetch;

export type CloudRunState = "running" | "idle" | "finished" | "failed" | "stopped" | "unknown";

export interface CloudLaunchRequest {
  prompt: string;
  /** Must be a GitHub repository URL (BUILD_PLAN #32: GitHub repos only). */
  repoUrl: string;
  ref?: string;
  model?: string;
}

export interface CloudRunHandle {
  vendor: CloudVendor;
  id: string;
  url?: string;
}

export interface CloudRunStatus {
  state: CloudRunState;
  summary?: string;
  prUrl?: string;
}

export interface CloudCodingAdapter {
  readonly vendor: CloudVendor;
  launch(req: CloudLaunchRequest): Promise<CloudRunHandle>;
  status(handle: CloudRunHandle): Promise<CloudRunStatus>;
  readEvents?(handle: CloudRunHandle): Promise<string[]>;
}

/** The vendor answered with a non-2xx status. The body is not kept, so no key or prompt leaks into logs. */
export class CloudApiError extends Error {
  readonly vendor: CloudVendor;
  readonly status: number;

  constructor(vendor: CloudVendor, status: number) {
    super(`${vendor} API returned HTTP ${status}`);
    this.name = "CloudApiError";
    this.vendor = vendor;
    this.status = status;
  }
}

/** The request is wrong before anything is sent, or a handle belongs to another vendor. */
export class CloudValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudValidationError";
  }
}

const GITHUB_REPO = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(\.git)?\/?$/;

export function validateLaunchRequest(req: CloudLaunchRequest): void {
  if (req.prompt.trim().length === 0) {
    throw new CloudValidationError("prompt is empty");
  }
  if (!GITHUB_REPO.test(req.repoUrl.trim())) {
    throw new CloudValidationError("repoUrl must be a github.com repository URL");
  }
}

export function assertHandle(handle: CloudRunHandle, vendor: CloudVendor): void {
  if (handle.vendor !== vendor) {
    throw new CloudValidationError(`handle is for ${handle.vendor}, not ${vendor}`);
  }
  if (handle.id.trim().length === 0) {
    throw new CloudValidationError("handle has no id");
  }
}

export function checkResponse(res: Response, vendor: CloudVendor): void {
  if (!res.ok) {
    throw new CloudApiError(vendor, res.status);
  }
}

/** Looks up a vendor status without reading inherited keys such as "constructor". */
export function mapStatus(
  table: Readonly<Record<string, CloudRunState>>,
  vendorStatus: string | undefined,
): CloudRunState {
  if (vendorStatus === undefined || !Object.prototype.hasOwnProperty.call(table, vendorStatus))
    return "unknown";
  return table[vendorStatus]!;
}
