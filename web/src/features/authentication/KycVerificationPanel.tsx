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

async function validateHumanDataUrl(
  dataUrl: string,
  mime: string,
  kind: "profile" | "aadhaar",
): Promise<{ ok: true; dataUrl: string; mime: string } | { ok: false; error: string }> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(dataUrl);
  } catch {
    return { ok: false, error: "Could not decode this image." };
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

  return { ok: true, dataUrl, mime };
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
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch {
    return { ok: false, error: "Could not read or decode this image." };
  }

  return validateHumanDataUrl(dataUrl, file.type, kind);
}

export function KycVerificationPanel({
  profile,
  onUpdated,
}: {
  profile: UserProfile | null;
  onUpdated: (next: UserProfile) => void;
}) {
  const { user, csrfToken, refresh } = useSession();
  const { isEnabled, getMeta } = useFeatureConfig();
  const digilockerEnabled = isEnabled("digilocker", false);
  const digilockerMeta = getMeta("digilocker");
  const { showAlert } = useCustomAlert();
  const [photoData, setPhotoData] = useState<{ dataUrl: string; mime: string } | null>(null);
  const [aadhaarImg, setAadhaarImg] = useState<{ dataUrl: string; mime: string } | null>(null);
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState(profile?.city ?? "");
  const [postalCode, setPostalCode] = useState(profile?.postal_code ?? "");
  const [country, setCountry] = useState(profile?.country ?? "");
  const [humanConfirmed, setHumanConfirmed] = useState(false);

  useEffect(() => {
    setCity(profile?.city ?? "");
    setPostalCode(profile?.postal_code ?? "");
    setCountry(profile?.country ?? "");
  }, [profile?.city, profile?.postal_code, profile?.country]);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [digi, setDigi] = useState<DigiLockerStatus | null>(null);
  const [plan, setPlan] = useState<Entitlements | null>(null);
  const [validating, setValidating] = useState<string | null>(null);
  const [importingGoogle, setImportingGoogle] = useState(false);
  const [saving, setSaving] = useState(false);
  const googleAvatarUrl = (profile?.avatar_url || user?.avatar_url || "").trim();

  async function handleImportGooglePhoto() {
    setImportingGoogle(true);
    setValidating("profile");
    try {
      const res = await apiRequest<{ data_url: string; mime: string }>("/auth/kyc/google-photo/");
      const check = await validateHumanDataUrl(res.data_url, res.mime, "profile");
      if (!check.ok) {
        showAlert(
          `Your Google photo didn't pass our face check: ${check.error} Please upload a clear selfie instead.`,
          "warning",
        );
        return;
      }
      setPhotoData({ dataUrl: check.dataUrl, mime: check.mime });
      setPhotoPreview(check.dataUrl);
      showAlert(
        "Google profile photo passed the face check! Tick the confirmation box below and click Save details.",
        "success",
      );
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not import your Google photo. Please upload a selfie directly.",
        "error",
      );
    } finally {
      setValidating(null);
      setImportingGoogle(false);
    }
  }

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

  const hasKycChanges =
    photoData !== null ||
    aadhaarImg !== null ||
    aadhaarNumber.trim() !== "" ||
    address.trim() !== "" ||
    city.trim() !== (profile?.city ?? "").trim() ||
    postalCode.trim() !== (profile?.postal_code ?? "").trim() ||
    country.trim() !== (profile?.country ?? "").trim();

  async function handleSaveKyc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasKycChanges) {
      showAlert("No changes to save. Update a field or upload a document first.", "warning");
      return;
    }
    if ((photoData || aadhaarImg) && !humanConfirmed) {
      showAlert(
        "Please confirm that the uploaded photo clearly shows your face and matches your ID document.",
        "error",
      );
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        human_photo_confirmed: humanConfirmed,
      };
      if (photoData) {
        payload.profile_photo_data = photoData.dataUrl;
        payload.profile_photo_mime = photoData.mime;
      }
      if (aadhaarImg) {
        payload.aadhaar_front_data = aadhaarImg.dataUrl;
        payload.aadhaar_front_mime = aadhaarImg.mime;
      }
      if (aadhaarNumber.trim()) payload.aadhaar_number = aadhaarNumber.trim();
      if (address.trim()) payload.address = address.trim();
      if (city.trim() !== (profile?.city ?? "").trim()) payload.city = city.trim();
      if (postalCode.trim() !== (profile?.postal_code ?? "").trim()) {
        payload.postal_code = postalCode.trim();
      }
      if (country.trim() !== (profile?.country ?? "").trim()) payload.country = country.trim();

      const updated = await apiRequest<UserProfile>("/auth/kyc/", {
        method: "PATCH",
        body: payload,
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
            {(photoPreview || (!profile?.has_profile_photo && googleAvatarUrl)) && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <img
                  className="kyc-preview-thumb"
                  src={photoData?.dataUrl || photoPreview || googleAvatarUrl}
                  alt="Profile preview"
                  referrerPolicy="no-referrer"
                />
                {!photoData && !profile?.has_profile_photo && googleAvatarUrl && (
                  <div style={{ display: "grid", gap: 6, flex: 1, minWidth: 160 }}>
                    <span className="display-id-pill" style={{ width: "fit-content" }}>
                      From Google (not saved for KYC yet)
                    </span>
                    <button
                      className="secondary-button"
                      type="button"
                      style={{ width: "fit-content", minHeight: 30, fontSize: 11 }}
                      disabled={importingGoogle || validating !== null}
                      onClick={() => void handleImportGooglePhoto()}
                    >
                      {importingGoogle ? "Checking face…" : "Use & verify Google photo"}
                    </button>
                  </div>
                )}
              </div>
            )}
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
                  ? "✓ Photo validated & ready — confirm below and save"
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
          label="Street / House address (encrypted)"
          placeholder={profile?.address_preview || "House / flat / street / landmark"}
          maxLength={500}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <FormField
          id="kyc-city"
          label="City"
          placeholder="e.g. Hyderabad"
          maxLength={100}
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <FormField
          id="kyc-postal-code"
          label="Pin / Postal code"
          placeholder="e.g. 500001"
          maxLength={20}
          value={postalCode}
          onChange={(e) => setPostalCode(e.target.value)}
        />
        <FormField
          id="kyc-country"
          label="Country"
          placeholder="e.g. India"
          maxLength={100}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
        />
        <div className="form-actions">
          <button
            className="primary-button"
            type="submit"
            disabled={!hasKycChanges || saving || validating !== null}
            title={!hasKycChanges ? "Make a change before saving" : undefined}
          >
            {saving ? "Encrypting & saving…" : "Save verification details"}
          </button>
        </div>
      </form>
    </section>
  );
}
