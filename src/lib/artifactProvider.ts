import { getExternalArtifactBaseUrl } from './envConfig';

/**
 * Pluggable External Firmware Artifact Provider contract.
 * Firmware binaries (.bin) are NEVER stored in Cloud Firestore or Firebase Storage.
 * Store only verified metadata (SHA-256 checksum, version, HTTPS download reference) in Firestore.
 */

export type ExternalArtifactProviderId =
  | 'unassigned'
  | 'github_releases'
  | 'cloudflare_r2'
  | 's3_compatible'
  | 'external_https';

export interface ExternalArtifactRef {
  provider: ExternalArtifactProviderId;
  url: string;
  sha256: string;
  sizeBytes?: number;
}

export interface FirmwareArtifactProvider {
  readonly id: ExternalArtifactProviderId;
  readonly label: string;
  isConfigured(): boolean;
  validateUrl(rawUrl: string): { valid: boolean; reason?: string };
}

export const EXTERNAL_PROVIDER_LABELS: Record<ExternalArtifactProviderId, string> = {
  unassigned: 'Not assigned (config metadata only)',
  github_releases: 'GitHub Releases / Actions Artifact',
  cloudflare_r2: 'Cloudflare R2 (S3-compatible)',
  s3_compatible: 'AWS S3 / Backblaze / MinIO',
  external_https: 'Custom HTTPS Artifact Server',
};

export function validateExternalArtifactUrl(rawUrl: string): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: true };
  if (trimmed.length > 240) {
    return { valid: false, reason: 'Artifact URL must be 240 characters or fewer.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'External firmware artifact URLs must use HTTPS.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Enter a valid HTTPS URL pointing to the compiled firmware artifact.' };
  }
}

export const externalHttpsArtifactProvider: FirmwareArtifactProvider = {
  id: 'external_https',
  label: EXTERNAL_PROVIDER_LABELS.external_https,
  isConfigured: () => Boolean(getExternalArtifactBaseUrl()),
  validateUrl: validateExternalArtifactUrl,
};
