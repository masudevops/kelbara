/// Shared HTML for transactional emails. Kept free of the Resend client
/// so pure email builders (and their unit tests) can import it.

/// Escapes user-controlled text (card titles, names, comment bodies)
/// before it's interpolated into email HTML, so nobody can inject
/// markup or links into emails sent to their teammates.
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function emailShell(bodyHtml: string, ctaUrl: string, ctaLabel: string): string {
  return `
    <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #14242E;">
      ${bodyHtml}
      <p style="margin-top: 24px;">
        <a href="${ctaUrl}" style="display: inline-block; background: #1D5C8A; color: white; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 500;">
          ${ctaLabel}
        </a>
      </p>
      <p style="margin-top: 32px; font-size: 12px; color: #55707D;">Kelbara</p>
    </div>
  `;
}
