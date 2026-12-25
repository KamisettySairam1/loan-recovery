import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useSession } from "../../app/SessionContext";
import { useCustomAlert } from "../../components/ui/CustomAlertService";
import { FormField } from "../../components/ui/FormField";
import { useModalScrollLock } from "../../components/ui/useModalScrollLock";
import { getProfile } from "../authentication/api";
import {
  getCommunicationStatus,
  sendEmailNotification,
  sendWhatsAppNotification,
  type CommunicationStatus,
} from "./api";

type SendNotificationModalProps = {
  open: boolean;
  onClose: () => void;
  defaultSubject: string;
  defaultMessage: string;
  entityType: string;
  entityId?: string;
  defaultRecipientType?: "self" | "other";
  defaultEmail?: string;
  defaultPhone?: string;
};

export function SendNotificationModal({
  open,
  onClose,
  defaultSubject,
  defaultMessage,
  entityType,
  entityId = "",
  defaultRecipientType = "other",
  defaultEmail = "",
  defaultPhone = "",
}: SendNotificationModalProps) {
  const { csrfToken } = useSession();
  const { showAlert } = useCustomAlert();
  const [recipientMode, setRecipientMode] = useState<"self" | "other">(defaultRecipientType);
  const [selfEmail, setSelfEmail] = useState("");
  const [selfPhone, setSelfPhone] = useState("");
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  const [status, setStatus] = useState<CommunicationStatus | null>(null);
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState(defaultPhone);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState(defaultMessage);
  const [sending, setSending] = useState(false);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);

  useModalScrollLock(open, onClose);

  useEffect(() => {
    if (!open) return;
    setRecipientMode(defaultRecipientType);
    setEmail(defaultEmail);
    setPhone(defaultPhone);
    setSubject(defaultSubject);
    setMessage(defaultMessage);
    setWhatsappUrl(null);
    const controller = new AbortController();
    void getCommunicationStatus(controller.signal).then(setStatus, () => {});
    void getProfile(controller.signal).then(
      (p) => {
        setSelfEmail(p.email || "");
        setSelfPhone(p.mobile_number || "");
      },
      () => {},
    );
    return () => controller.abort();
  }, [open, defaultSubject, defaultMessage, defaultRecipientType, defaultEmail, defaultPhone]);

  if (!open) return null;

  const targetEmail = recipientMode === "self" ? (selfEmail || defaultEmail).trim() : email.trim();
  const targetPhone = recipientMode === "self" ? (selfPhone || defaultPhone).trim() : phone.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (channel === "email" && !targetEmail) {
      showAlert(
        recipientMode === "self"
          ? "No email found on your profile. Add one in Settings or switch to 'For someone else'."
          : "Enter a recipient email address.",
        "warning",
      );
      return;
    }
    if (channel === "whatsapp" && !targetPhone) {
      showAlert(
        recipientMode === "self"
          ? "No mobile number found on your profile. Add one in Settings or switch to 'For someone else'."
          : "Enter a WhatsApp number with country code.",
        "warning",
      );
      return;
    }
    setSending(true);
    setWhatsappUrl(null);
    try {
      if (channel === "email") {
        const result = await sendEmailNotification(
          {
            recipient_email: targetEmail,
            subject: subject.trim(),
            message: message.trim(),
            entity_type: entityType,
            entity_id: entityId,
          },
          csrfToken,
        );
        showAlert(
          result.status === "sent"
            ? "Email sent successfully."
            : "Email logged locally (configure SMTP env vars for live delivery).",
        );
        onClose();
      } else {
        const result = await sendWhatsAppNotification(
          {
            phone_number: targetPhone,
            message: message.trim(),
            entity_type: entityType,
            entity_id: entityId,
          },
          csrfToken,
        );
        if (result.status === "sent") {
          showAlert("WhatsApp message sent via Business Cloud API.");
          onClose();
        } else if (result.whatsapp_url) {
          setWhatsappUrl(result.whatsapp_url);
          showAlert("WhatsApp link generated — click Open WhatsApp to send.");
        }
      }
    } catch (requestError) {
      showAlert(
        requestError instanceof Error ? requestError.message : "Could not send notification.",
        "error",
      );
    } finally {
      setSending(false);
    }
  }

  const emailModeLabel = status?.email_configured
    ? "Email ready — instant delivery"
    : "Email delivery is currently unavailable";

  return createPortal(
    <div
      className="ds-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Send notification"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ds-modal">
        <div className="ds-modal-header">
          <h2>Send via Email or WhatsApp</h2>
          <button
            className="icon-close-button"
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            title="Close"
          >
            ×
          </button>
        </div>

        <form className="ds-modal-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="ds-modal-body">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
              <div className="comm-channel-tabs" role="radiogroup" aria-label="Send to" style={{ marginBottom: 0 }}>
                <button
                  className={recipientMode === "self" ? "primary-button" : "secondary-button"}
                  type="button"
                  role="radio"
                  aria-checked={recipientMode === "self"}
                  onClick={() => setRecipientMode("self")}
                >
                  For me
                </button>
                <button
                  className={recipientMode === "other" ? "primary-button" : "secondary-button"}
                  type="button"
                  role="radio"
                  aria-checked={recipientMode === "other"}
                  onClick={() => setRecipientMode("other")}
                >
                  For someone else
                </button>
              </div>

              <div className="comm-channel-tabs" role="tablist" aria-label="Notification channel" style={{ marginBottom: 0 }}>
                <button
                  className={channel === "email" ? "primary-button" : "secondary-button"}
                  type="button"
                  role="tab"
                  aria-selected={channel === "email"}
                  onClick={() => {
                    setChannel("email");
                    setWhatsappUrl(null);
                  }}
                >
                  Email
                </button>
                <button
                  className={channel === "whatsapp" ? "primary-button" : "secondary-button"}
                  type="button"
                  role="tab"
                  aria-selected={channel === "whatsapp"}
                  onClick={() => setChannel("whatsapp")}
                >
                  WhatsApp
                </button>
              </div>
            </div>

            {status && (
              <span className="comm-mode-pill" style={{ marginBottom: 0, alignSelf: "flex-start" }}>
                {channel === "email"
                  ? emailModeLabel
                  : status.whatsapp_configured
                    ? "WhatsApp automatic delivery active"
                    : "Manual send (one-click WhatsApp) · Automatic sending coming soon with Pro plans"}
              </span>
            )}

            {channel === "email" ? (
              <>
                {recipientMode === "self" ? (
                  <div className="access-info-box">
                    Using your account email: <strong>{targetEmail || "Not set in Profile"}</strong>
                  </div>
                ) : (
                  <FormField
                    id="comm-email"
                    label="Recipient email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                )}
                <FormField
                  id="comm-subject"
                  label="Subject"
                  value={subject}
                  maxLength={200}
                  onChange={(event) => setSubject(event.target.value)}
                  required
                />
              </>
            ) : recipientMode === "self" ? (
              <div className="access-info-box">
                Using your account mobile: <strong>{targetPhone || "Not set in Profile"}</strong>
              </div>
            ) : (
              <FormField
                id="comm-phone"
                label="WhatsApp number (with country code, e.g. 919876543210)"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
              />
            )}

            <div className="form-field">
              <label className="form-field-label" htmlFor="comm-message">Message</label>
              <textarea
                id="comm-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={2000}
                required
              />
            </div>

            <p className="password-guidance">
              Recipient contacts and message contents are encrypted at rest in DhanSetu logs.
            </p>

            {whatsappUrl && (
              <a
                className="primary-button"
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ alignSelf: "flex-start" }}
              >
                Open WhatsApp to send →
              </a>
            )}
          </div>

          <div className="ds-modal-footer">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit" disabled={sending}>
              {sending
                ? "Sending…"
                : channel === "email"
                  ? "Send email"
                  : status?.whatsapp_configured
                    ? "Send WhatsApp"
                    : "Generate WhatsApp link"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
