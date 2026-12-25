import "server-only";

/* Sending through Brevo, as the POS does. The portal needs its own key in .env:
   BREVO_API_KEY and EMAIL_FROM (an address verified in that Brevo account). */

export const emailReady = () => !!(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail(mail: {
  fromName: string;
  replyTo: string;
  to: string;
  subject: string;
  text: string;
  file: { name: string; data: Uint8Array };
}): Promise<boolean> {
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: mail.fromName, email: process.env.EMAIL_FROM },
        replyTo: mail.replyTo ? { email: mail.replyTo } : undefined,
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        attachment: [{ name: mail.file.name, content: Buffer.from(mail.file.data).toString("base64") }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) console.error("Email was refused", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Email failed", err);
    return false;
  }
}
