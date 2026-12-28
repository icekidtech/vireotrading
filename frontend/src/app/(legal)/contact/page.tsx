import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ContactForm } from "@/components/support/ContactForm";
import { SUPPORT_EMAIL } from "@/lib/support";
import { supportWhatsapp } from "@/lib/support-server";

export const metadata: Metadata = { title: "Support and contact", description: "Get help with Vireo Trading, or send us a message." };

export default async function ContactPage() {
  // Read when the page is asked for, so the number can be set or changed without a rebuild.
  await connection();
  const whatsapp = supportWhatsapp();

  return (
    <>
      <h1>Support and contact</h1>
      <p>Questions, problems and ideas are all welcome.</p>

      <h2>Send us a message</h2>
      <ContactForm />

      <h2>Other ways to reach us</h2>
      <p>
        Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
      {whatsapp ? (
        <p>
          <a href={whatsapp} target="_blank" rel="noreferrer">Message us on WhatsApp</a>
        </p>
      ) : null}
      <p>
        Have an account? <Link href="/login">Sign in</Link> to chat with the team and give feedback from the Support page.
      </p>
    </>
  );
}
