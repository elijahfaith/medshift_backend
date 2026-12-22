import '../src/sanitize-env';
import { MailService } from '../src/common/otp/mail.service';

/** npm run mail:test -- you@example.com */
async function main() {
  const to = process.argv[2];
  if (!to) throw new Error('Usage: npm run mail:test -- you@example.com');
  const mail = new MailService();
  if (!mail.isConfigured) {
    throw new Error('Set RESEND_API_KEY and MAIL_FROM in .env first.');
  }
  await mail.send(to, 'MedShift email works', '<p>Resend is set up correctly.</p>');
  console.log(`Accepted by Resend for ${to}. Check the inbox.`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
