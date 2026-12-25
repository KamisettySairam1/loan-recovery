import { apiRequest } from "../../shared/api";

export type CommunicationStatus = {
  email_configured: boolean;
  email_mode: "brevo_api" | "resend_api" | "smtp" | "console_dev";
  whatsapp_configured: boolean;
  whatsapp_mode: "whatsapp_cloud" | "whatsapp_link";
};

export type CommunicationLog = {
  id: string;
  channel: "email" | "whatsapp";
  recipient_masked: string;
  subject: string;
  message_preview: string;
  entity_type: string;
  entity_id: string;
  status: "sent" | "logged_local" | "link_generated" | "failed";
  provider: string;
  error_message: string;
  created_at: string;
  whatsapp_url?: string | null;
};

export function getCommunicationStatus(signal?: AbortSignal): Promise<CommunicationStatus> {
  return apiRequest<CommunicationStatus>("/communications/status/", { signal });
}

export function listCommunicationLogs(signal?: AbortSignal): Promise<CommunicationLog[]> {
  return apiRequest<CommunicationLog[]>("/communications/logs/", { signal });
}

export function sendEmailNotification(
  payload: {
    recipient_email: string;
    subject: string;
    message: string;
    entity_type?: string;
    entity_id?: string;
  },
  csrfToken: string,
): Promise<CommunicationLog> {
  return apiRequest<CommunicationLog>("/communications/email/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}

export function sendWhatsAppNotification(
  payload: {
    phone_number: string;
    message: string;
    entity_type?: string;
    entity_id?: string;
  },
  csrfToken: string,
): Promise<CommunicationLog> {
  return apiRequest<CommunicationLog>("/communications/whatsapp/", {
    method: "POST",
    body: payload,
    csrfToken,
  });
}
