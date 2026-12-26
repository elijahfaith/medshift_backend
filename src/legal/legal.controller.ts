import { Controller, Get, Header } from '@nestjs/common';

const page = (title: string, body: string) => `<!doctype html><html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | MedShift Africa</title>
<style>body{font-family:system-ui,Arial,sans-serif;max-width:720px;margin:0 auto;padding:40px 24px;color:#0f172a;line-height:1.65}
h1{color:#0f766e}h2{margin-top:32px;font-size:1.15rem}</style></head><body><h1>${title}</h1>${body}</body></html>`;

/** Public pages Google Play asks for: a privacy policy and a way to request deletion. */
@Controller('legal')
export class LegalController {
  private get contact() {
    const email = process.env.SUPPORT_EMAIL;
    return email
      ? `<a href="mailto:${email}">${email}</a>`
      : 'MedShift support through the app';
  }

  @Get('privacy')
  @Header('Content-Type', 'text/html; charset=utf-8')
  privacy() {
    return page(
      'Privacy Policy',
      `<p>MedShift Africa connects healthcare professionals with facilities that need staff.</p>
<h2>What we collect</h2><ul>
<li>Account details: name, email, phone number, profession and profile photo.</li>
<li>Professional records: licence number, date of birth, licence document and CV.</li>
<li>Work records: applications, attendance times, hours, reviews and reports.</li>
<li>Location: used while the app is open to show jobs near you, and once at clock-in to confirm you are at the facility.</li>
<li>Payments: fee and payout records, and the bank details you enter for a withdrawal. Card details go directly to Paystack and never reach us.</li>
<li>Notifications: an identifier for your phone, so we can alert you about jobs, shifts and payments. It is removed when you sign out.</li></ul>
<h2>How it is used and shared</h2><p>We use it to verify licences, match you with jobs, record attendance and pay you. A facility sees your profile, CV and licence status when you apply to it. We rely on Paystack (payments), Cloudinary (file storage), Google (maps and push notifications) and our hosting and email providers. We do not sell personal data.</p>
<h2>Your rights</h2><p>Under Nigerian data protection law you can view, correct, export or delete your data. Export and deletion are in the app under Profile &gt; Data &amp; Privacy.</p>
<h2>Retention</h2><p>Personal data is kept while your account is open. After deletion, de-identified attendance and payment records are kept for accounting.</p>
<h2>Contact</h2><p>${this.contact}</p>`,
    );
  }

  @Get('delete-account')
  @Header('Content-Type', 'text/html; charset=utf-8')
  deleteAccount() {
    return page(
      'Delete your MedShift account',
      `<h2>In the app</h2><p>Open <b>Profile &gt; Data &amp; Privacy &gt; Delete my account</b> and confirm with your password. Deletion is immediate.</p>
<h2>Without the app</h2><p>Contact ${this.contact} from your registered email address.</p>
<h2>What is deleted</h2><p>Your name, contact details, photo, CV, licence documents, notifications and open applications.</p>
<h2>What is kept</h2><p>Attendance and payment records without your identity, for accounting.</p>`,
    );
  }
}
