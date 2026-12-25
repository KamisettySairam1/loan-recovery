import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useFeatureConfig } from "../../app/FeatureConfigContext";
import { useSession } from "../../app/SessionContext";
import { useCustomAlert } from "../../components/ui/CustomAlertService";
import { FormField } from "../../components/ui/FormField";
import { apiRequest } from "../../shared/api";
import type { UserProfile } from "./api";

type DigiLockerStatus = {
  configured: boolean;
  verified: boolean;
  connected_at: string | null;
  note: string;
};

type Entitlements = {
  plan: string;
  plan_label: string;
  billing_enabled: boolean;
};

type BrowserFaceDetector = {
  detect: (source: HTMLImageElement | HTMLCanvasElement) => Promise<Array<unknown>>;
};

declare global {
  interface Window {
    FaceDetector?: new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => BrowserFaceDetector;
  }
}

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = dataUrl;
  });
}

/**
 * Validates that an uploaded KYC image is a real, clear, properly proportioned
 * human photo (or ID card containing a human portrait) rather than a random
 * icon, blank canvas, logo, or extreme banner.
 */
async function validateHumanImage(
  file: File,
  kind: "profile" | "aadhaar",
): Promise<{ ok: true; dataUrl: string; mime: string } | { ok: false; error: string }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: "Only clear JPEG, PNG, or WebP photos are allowed (no GIF, SVG, or PDF).",
    };
  }
  const minBytes = kind === "profile" ? 5_000 : 10_000;
  if (file.size < minBytes) {
    return {
      ok: false,
      error: `Image is too small or blank. Upload a real photo (minimum ${minBytes / 1000} KB).`,
    };
  }
  if (file.size > 2.5 * 1024 * 1024) {
    return { ok: false, error: "Please select an image smaller than 2.5 MB." };
  }

  let dataUrl: string;
  let img: HTMLImageElement;
  try {
    dataUrl = await readFileAsDataUrl(file);
    img = await loadImage(dataUrl);
  } catch {
    return { ok: false, error: "Could not read or decode this image." };
  }

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const ratio = w / Math.max(h, 1);

  if (kind === "profile") {
    if (w < 200 || h < 200) {
      return { ok: false, error: "Profile photo must be at least 200×200 pixels." };
    }
    if (ratio < 0.5 || ratio > 1.8) {
      return {
        ok: false,
        error: "Profile photo must be portrait or square-ish framing of your face.",
      };
    }
  } else {
    if (w < 400 || h < 250) {
      return { ok: false, error: "Aadhaar front image must be at least 400×250 pixels." };
    }
    if (ratio < 1.15 || ratio > 2.1) {
      return {
        ok: false,
        error: "Aadhaar front image must be landscape (ID card framing).",
      };
    }
  }

  // Draw to small canvas to check variance (reject blank/solid/logo images)
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { ok: false, error: "Your browser could not inspect this image." };
  }
  ctx.drawImage(img, 0, 0, 96, 96);
  const { data } = ctx.getImageData(0, 0, 96, 96);

  let sumLum = 0;
  let sumLumSq = 0;
  const count = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sumLum += lum;
    sumLumSq += lum * lum;
  }
  const mean = sumLum / count;
  const stdDev = Math.sqrt(Math.max(0, sumLumSq / count - mean * mean));
  if (stdDev < 18) {
    return {
      ok: false,
      error: "Image appears blank, blurry, or single-color. Please upload a real photo.",
    };
  }

  // Use native browser FaceDetector when available (Chrome/Edge/Android)
  if (typeof window.FaceDetector === "function") {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await detector.detect(img);
      if (faces.length === 0) {
        return {
          ok: false,
          error:
            kind === "profile"
              ? "We couldn't detect a face clearly. Please take or upload a well-lit selfie looking straight at the camera."
              : "We couldn't detect a portrait on your ID card. Please upload a clear, well-lit photo of the front side.",
        };
      }
    } catch {
      // Fallback safely if FaceDetector throws on an unsupported platform
    }
  }

  return { ok: true, dataUrl, mime: file.type };
}

export function KycVerificationPanel({
  profile,
  onUpdated,
}: {
  profile: UserProfile | null;
  onUpdated: (next: UserProfile) => void;
}) {
  const { csrfToken, refresh } = useSession();
  const { isEnabled, getMeta } = useFeatureConfig();
  const digilockerEnabled = isEnabled("digilocker", false);
  const digilockerMeta = getMeta("digilocker");
  const { showAlert } = useCustomAlert();
  const [photoData, setPhotoData] = useState<{ dataUrl: string; mime: string } | null>(null);
  const [aadhaarImg, setAadhaarImg] = useState<{ dataUrl: string; mime: string } | null>(null);
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [address, setAddress] = useState("");
  const [humanConfirmed, setHumanConfirmed] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [digi, setDigi] = useState<DigiLockerStatus | null>(null);
  const [plan, setPlan] = useState<Entitlements | null>(null);
  const [validating, setValidating] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ has_photo: boolean; data_url: string | null }>("/auth/kyc/photo/", {
      signal: controller.signal,
    }).then((res) => setPhotoPreview(res.data_url), () => {});
    if (digilockerEnabled) {
      void apiRequest<DigiLockerStatus>("/auth/digilocker/status/", {
        signal: controller.signal,
      }).then(setDigi, () => {});
    }
    void apiRequest<Entitlements>("/auth/entitlements/", {
      signal: controller.signal,
    }).then(setPlan, () => {});
    return () => controller.abort();
  }, [digilockerEnabled]);

  async function onPickFile(
    event: ChangeEvent<HTMLInputElement>,
    kind: "profile" | "aadhaar",
    setter: (val: { dataUrl: string; mime: string } | null) => void,
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    setValidating(kind);
    const result = await validateHumanImage(file, kind);
    setValidating(null);
    if (!result.ok) {
      event.target.value = "";
      setter(null);
      showAlert(result.error, "error");
      return;
    }
    setter({ dataUrl: result.dataUrl, mime: result.mime });
    showAlert(
      kind === "profile"
        ? "Profile face photo checked and ready to upload."
        : "Aadhaar front image checked and ready to upload.",
    );
  }

  async function handleSaveKyc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((photoData || aadhaarImg) && !humanConfirmed) {
      showAlert(
        "Please confirm that the uploaded photo clearly shows your face and matches your ID document.",
        "error",
      );
      return;
    }
    setSaving(true);
    try {
      const updated = await apiRequest<UserProfile>("/auth/kyc/", {
        method: "PATCH",
        body: {
          profile_photo_data: photoData?.dataUrl,
          profile_photo_mime: photoData?.mime,
          aadhaar_front_data: aadhaarImg?.dataUrl,
          aadhaar_front_mime: aadhaarImg?.mime,
          aadhaar_number: aadhaarNumber.trim() || undefined,
          address: address.trim() || undefined,
          human_photo_confirmed: humanConfirmed,
        },
        csrfToken,
      });
      onUpdated(updated);
      if (photoData) setPhotoPreview(photoData.dataUrl);
      setPhotoData(null);
      setAadhaarImg(null);
      setAadhaarNumber("");
      setAddress("");
      setHumanConfirmed(false);
      await refresh();
      showAlert("Verification details encrypted and saved.");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Could not save KYC details.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDigiLocker() {
    try {
      const res = await apiRequest<{ authorize_url: string }>("/auth/digilocker/initiate/", {
        method: "POST",
        csrfToken,
      });
      window.open(res.authorize_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "DigiLocker is not configured yet.", "error");
    }
  }

  return (
    <section className="panel form-panel" aria-label="Identity and KYC verification">
      <div className="panel-heading form-panel-heading">
        <div>
          <h2>Identity &amp; Address Verification (KYC)</h2>
          <p>
            90% profile completion (including a clear selfie, PAN, ID document &amp; address) is required before posting or entering recovery agreements.
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {profile?.display_id && <span className="display-id-pill">{profile.display_id}</span>}
          <span className="status-pill status-approved">
            {profile?.kyc_status ?? "unverified"}
          </span>
          {plan && <span className="display-id-pill">{plan.plan_label}</span>}
        </div>
      </div>

      <form className="entity-form" onSubmit={(e) => void handleSaveKyc(e)}>
        <div className="kyc-grid" style={{ gridColumn: "1 / -1" }}>
          <div className="kyc-upload-card">
            <strong>Profile Photo (Selfie)</strong>
            {photoPreview && <img className="kyc-preview-thumb" src={photoPreview} alt="Profile preview" />}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void onPickFile(e, "profile", setPhotoData)}
              aria-label="Upload profile photo (selfie)"
            />
            <span className="approval-meta">
              {validating === "profile"
                ? "Checking face & clarity…"
                : photoData
                  ? "✓ Selfie validated & ready"
                  : profile?.has_profile_photo
                    ? "Encrypted photo on file"
                    : "Clear, well-lit selfie (min 200×200, JPEG/PNG/WebP)"}
            </span>
          </div>

          <div className="kyc-upload-card">
            <strong>ID Document (Aadhaar Front)</strong>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void onPickFile(e, "aadhaar", setAadhaarImg)}
              aria-label="Upload Aadhaar front photo"
            />
            <span className="approval-meta">
              {validating === "aadhaar"
                ? "Checking card framing & portrait…"
                : aadhaarImg
                  ? "✓ Aadhaar front validated & ready"
                  : profile?.has_aadhaar_front
                    ? "Encrypted Aadhaar front on file"
                    : "Landscape card with visible portrait (min 400×250)"}
            </span>
            {profile?.aadhaar_masked && (
              <span className="display-id-pill">{profile.aadhaar_masked}</span>
            )}
          </div>

          {digilockerEnabled && (
            <div className="kyc-upload-card">
              <strong>{String(digilockerMeta.display_name || "DigiLocker Verification")}</strong>
              <span className="approval-meta">
                {digi?.note ?? String(digilockerMeta.description || "Optional government-backed identity verification.")}
              </span>
              <button
                className="secondary-button"
                type="button"
                onClick={() => void handleDigiLocker()}
                disabled={!digi?.configured}
              >
                {digi?.verified
                  ? "✓ DigiLocker verified"
                  : digi?.configured
                    ? "Connect DigiLocker"
                    : "DigiLocker (pending setup)"}
              </button>
            </div>
          )}
        </div>

        {(photoData || aadhaarImg) && (
          <label
            style={{
              gridColumn: "1 / -1",
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={humanConfirmed}
              onChange={(e) => setHumanConfirmed(e.target.checked)}
              required
            />
            I confirm this photo clearly shows my face and my original ID document (edited, blurry, or third-party images cannot be verified).
          </label>
        )}

        <FormField
          id="kyc-aadhaar-number"
          label="Aadhaar number (optional, masked & fingerprinted)"
          placeholder="12-digit Aadhaar number"
          maxLength={14}
          value={aadhaarNumber}
          onChange={(e) => setAadhaarNumber(e.target.value)}
        />
        <FormField
          id="kyc-address"
          label="Residential address (encrypted)"
          placeholder={profile?.address_preview || "House / street / city / state / PIN"}
          maxLength={500}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <div className="form-actions">
          <button className="primary-button" type="submit" disabled={saving || validating !== null}>
            {saving ? "Encrypting & saving…" : "Save verification details"}
          </button>
        </div>
      </form>
    </section>
  );
}
